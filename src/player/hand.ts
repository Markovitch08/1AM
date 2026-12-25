import type { Pullable } from '../world/lift';
import * as THREE from 'three';
import { g } from '../core/ctx';
import { GROUPS, L, RAPIER, type Ent } from '../core/physics';
import { clamp, inBox, type V3 } from '../core/util';
import type { Character } from '../chars/character';
import type { Item } from '../world/items';
import { TOP, VAULTS, type Rect } from '../world/layout';
import type { Furn } from '../world/store';
import { HandModel } from './handmodel';
import { LEAN } from './input';

export type Grip =
  | { t: 'item'; item: Item; rel: THREE.Matrix4 }
  | { t: 'char'; char: Character; part: number; local: THREE.Vector3 }
  | { t: 'furn'; furn: Furn; local: THREE.Vector3 }
  | { t: 'door'; door: Pullable }
  | { t: 'climb'; at: THREE.Vector3; rect: Rect };

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

/** Drives a body so it lands on a pose at the end of this step, without ever teleporting through things. */
export function chase(body: RAPIER.RigidBody, p: THREE.Vector3, q: THREE.Quaternion | null, dt: number, maxV: number, k = 1) {
  const t = body.translation();
  _v.set(p.x - t.x, p.y - t.y, p.z - t.z).multiplyScalar(k / dt);
  if (_v.length() > maxV) _v.setLength(maxV);
  body.setLinvel(_v, true);
  if (!q) return;
  const r = body.rotation();
  _q.set(-r.x, -r.y, -r.z, r.w).premultiply(q);
  if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
  const a = 2 * Math.acos(clamp(_q.w, -1, 1));
  const s = Math.sqrt(Math.max(1e-9, 1 - _q.w * _q.w));
  _v2.set(_q.x, _q.y, _q.z).multiplyScalar(((a / s) * k) / dt);
  if (_v2.length() > 45) _v2.setLength(45);
  body.setAngvel(_v2, true);
}

export class Hand {
  readonly target = new THREE.Vector3(0, 1, 0);
  readonly targetQ = new THREE.Quaternion();
  /** Smoothed real hand velocity: what punches and throws are measured by. */
  readonly vel = new THREE.Vector3();
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  grip: Grip | null = null;
  ent: Ent;
  private skin: HandModel;
  private model: THREE.Group;
  private hist: THREE.Vector3[] = [];
  private col: RAPIER.Collider;
  /** How far the player is squeezing, 0 to 1: index finger, then the rest. */
  index = 0;
  squeeze = 0;

  constructor(readonly side: 0 | 1) {
    const body = g.physics.body('dynamic', { x: 0, y: 1, z: 2.7 }, undefined, (d) => d.setGravityScale(0).setCcdEnabled(true).setCanSleep(false));
    this.ent = g.physics.ent('hand', body, this);
    this.col = g.physics.collider(RAPIER.ColliderDesc.ball(0.055), this.ent, { groups: GROUPS.hand, mass: 1.6, friction: 0.5, events: true });
    this.skin = new HandModel(side);
    this.model = this.skin.root;
    g.scene.add(this.model);
  }

  private leaving: Pullable | null = null;
  /** Seconds until an opened hand can push things again. */
  private softT = 0;

  pulse(s: number, ms: number) {
    g.player.input.pulse(this.side, s, ms);
  }
  get speed() {
    return this.vel.length();
  }
  /** Palm centre, nudged toward the fingers. */
  palm(out: THREE.Vector3) {
    return out.set(this.side ? -0.02 : 0.02, 0, -0.045).applyQuaternion(this.quat).add(this.pos);
  }

  /** Jump the hand (and whatever it holds) with the player, without registering as a swing. */
  warp() {
    this.ent.body.setTranslation(this.target, true);
    this.ent.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.hist.length = 0;
    this.vel.set(0, 0, 0);
    if (this.grip?.t === 'item' && this.grip.item.ent) {
      _m.compose(this.target, this.targetQ, ONE).multiply(this.grip.rel).decompose(_v, _q, _v2);
      this.grip.item.ent.body.setTranslation(_v, true);
      this.grip.item.ent.body.setRotation(_q, true);
    }
  }

  drive(dt: number) {
    if (this.softT > 0 && (this.softT -= dt) <= 0) this.solid(!this.grip);
    this.hist.push(this.target.clone());
    if (this.hist.length > 5) this.hist.shift();
    const n = this.hist.length;
    if (n > 1) this.vel.copy(this.hist[n - 1]).sub(this.hist[0]).divideScalar(dt * (n - 1));
    if (this.speed > 4) g.sfx.whoosh(this.pos, clamp(this.speed / 9, 0, 1));

    const b = this.ent.body;
    const t = b.translation();
    if (_v.set(t.x, t.y, t.z).distanceTo(this.target) > 0.7) b.setTranslation(this.target, true);
    chase(b, this.target, null, dt, 16);

    const gp = this.grip;
    if (!gp) {
      // The one just let go of is still in the fingers: opening them is not a shove.
      if (this.leaving && this.leaving.handle(_v).distanceTo(this.pos) > 0.13) this.leaving = null;
      for (const d of g.stations.doors) if (d !== this.leaving) d.push(this.pos);
      return;
    }
    if (gp.t === 'door') {
      if (gp.door.handle(_v).distanceTo(this.target) > 0.45) this.let();
      else gp.door.pull(this.target);
      return;
    }
    if (gp.t === 'item') {
      if (gp.item.gone || !gp.item.ent) {
        this.let();
        return;
      }
      _m.compose(this.target, this.targetQ, ONE).multiply(gp.rel);
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      _m.decompose(p, q, _v2);
      const ib = gp.item.ent.body;
      const it = ib.translation();
      if (Math.hypot(it.x - p.x, it.y - p.y, it.z - p.z) > 1.4) ib.setTranslation(p, true);
      chase(ib, p, q, dt, 17, 0.92);
    } else if (gp.t === 'char') {
      if (!gp.char.alive || !gp.char.rig.live) {
        this.let();
        return;
      }
      const pb = gp.char.rig.bodies[gp.part];
      _v2.copy(gp.local).applyMatrix4(gp.char.rig.bones[gp.part].matrixWorld);
      if (_v2.distanceTo(this.target) > 1.1) {
        this.let();
        return;
      }
      _v.copy(this.target).sub(_v2).multiplyScalar(0.55 / dt);
      if (_v.length() > 11) _v.setLength(11);
      pb.setLinvel(_v, true);
      gp.char.grabbedBy(this, gp.part);
    } else if (gp.t === 'furn') {
      if (gp.furn.broken) {
        this.let();
        return;
      }
      gp.furn.loosen();
      const fb = gp.furn.ent.body;
      const ft = fb.translation();
      const fr = fb.rotation();
      _v2.copy(gp.local).applyQuaternion(_q2.set(fr.x, fr.y, fr.z, fr.w)).add(_v.set(ft.x, ft.y, ft.z));
      const vp = fb.velocityAtPoint(_v2);
      _v.copy(this.target).sub(_v2);
      if (_v.length() > 0.9) {
        this.let();
        return;
      }
      _v.multiplyScalar(1500).sub(_v2.clone().set(vp.x, vp.y, vp.z).multiplyScalar(90));
      if (_v.length() > 700) _v.setLength(700);
      fb.applyImpulseAtPoint(_v.multiplyScalar(dt), _v2, true);
    }
  }

  private solid(on: boolean) {
    this.softT = 0;
    this.col.setCollisionGroups(on ? GROUPS.hand : GROUPS.none);
  }

  holdItem(it: Item, snap: boolean) {
    // Taking something out of the other hand is allowed.
    for (const h of g.player.hands) if (h !== this && h.grip?.t === 'item' && h.grip.item === it) h.let();
    g.items.setHeld(it, this);
    const rel = new THREE.Matrix4();
    const gr = it.def.grip;
    if (gr) {
      // In VR a long thing lines up with the real handle in the player's fist; a gun lines up with their finger.
      const lean = g.player.input.xr && !gr.level ? -LEAN : 0;
      rel.makeRotationX(lean).multiply(_m.makeTranslation(0, -gr.y, -0.01));
    }
    else {
      _m.compose(this.pos, this.quat, ONE).invert();
      rel.multiplyMatrices(_m, it.m);
      _v.setFromMatrixPosition(rel);
      // Pull it into the palm so nothing floats beside the hand.
      const s = it.def.shape;
      const half = s.t === 'ball' ? s.r : s.t === 'cyl' ? s.r : Math.min(s.w, s.d) / 2;
      const max = half + 0.05;
      if (snap) _v.set(0, 0, -0.03 - half);
      else if (_v.length() > max) _v.setLength(max);
      rel.setPosition(_v);
      if (snap) {
        rel.identity().setPosition(_v);
        if (s.t === 'box' && s.w > 0.15) rel.makeRotationY(0).setPosition(_v);
      }
    }
    this.grip = { t: 'item', item: it, rel };
    this.solid(false);
    this.pulse(0.3, 25);
    g.director.picked(it);
  }

  /** Try to take hold of whatever is under the palm. */
  grab() {
    const p = this.palm(_v2.clone());
    const loose = g.items.grabbable(p, 0.115);
    const door = g.stations.doors.find((d) => d.handle(_v).distanceTo(p) < 0.1);
    if (door && (!loose || loose.d > 0.04)) {
      this.grip = { t: 'door', door };
      this.solid(false);
      this.pulse(0.4, 30);
      return;
    }
    const bin = g.stations.binAt(p);
    if (bin && (!loose || loose.d > 0.02 || loose.item.def.id === bin.id)) {
      const it = g.items.spawn(bin.id, this.pos);
      this.holdItem(it, true);
      g.sfx.pop(p);
      return;
    }
    if (loose) {
      this.holdItem(loose.item, false);
      return;
    }
    let done = false;
    let bestD = 9;
    let best: Ent | null = null;
    g.physics.overlap(p, 0.13, ((0xffff << 16) | L.CHARS) >>> 0, (e) => {
      if (e.type !== 'char') return;
      const t = e.body.translation();
      const d = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
      if (d < bestD) [bestD, best] = [d, e];
    });
    if (best) {
      this.holdChar((best as Ent).ref, (best as Ent).part, p);
      return;
    }
    for (const r of VAULTS) {
      if (inBox(p, { min: { x: r.x - r.w / 2, y: TOP - 0.14, z: r.z - r.d / 2 }, max: { x: r.x + r.w / 2, y: TOP + 0.1, z: r.z + r.d / 2 } }, 0.05)) {
        this.grip = { t: 'climb', at: this.target.clone(), rect: r };
        this.solid(false);
        this.pulse(0.4, 30);
        g.sfx.clack(p, 3);
        return;
      }
    }
    g.physics.overlap(p, 0.1, ((0xffff << 16) | L.FURN) >>> 0, (e) => {
      if (done || e.type !== 'furn') return;
      done = true;
      const t = e.body.translation();
      const r = e.body.rotation();
      const local = p.clone().sub(_v.set(t.x, t.y, t.z)).applyQuaternion(_q.set(-r.x, -r.y, -r.z, r.w));
      this.grip = { t: 'furn', furn: e.ref, local };
      this.solid(false);
      this.pulse(0.4, 30);
    });
  }
  holdChar(c: Character, part: number, p: V3) {
    const local = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(c.rig.bones[part].matrixWorld.clone().invert());
    if (local.length() > 0.3) local.setLength(0.12);
    this.grip = { t: 'char', char: c, part, local };
    this.solid(false);
    this.pulse(0.5, 40);
    c.grabbedBy(this, part);
  }

  /** Open the hand. `toss` overrides the measured hand velocity (desktop throws). */
  let(toss?: THREE.Vector3) {
    const gp = this.grip;
    this.grip = null;
    this.solid(true);
    if (!gp) return;
    if (gp.t === 'door') this.leaving = gp.door;
    if (gp.t === 'item') {
      // Fingers are still wrapped around it: do not knock it over on the way out.
      this.softT = 0.35;
      this.col.setCollisionGroups(GROUPS.handSoft);
      if (gp.item.gone) return;
      g.items.setHeld(gp.item, null);
      const b = gp.item.ent?.body;
      if (b) {
        if (toss) b.setLinvel(toss, true);
        else {
          _v.copy(this.vel).multiplyScalar(this.speed > 1.2 ? 1.3 : 0.6);
          if (_v.length() > 17) _v.setLength(17);
          b.setLinvel(_v, true);
        }
        const w = b.angvel();
        b.setAngvel({ x: clamp(w.x, -12, 12), y: clamp(w.y, -12, 12), z: clamp(w.z, -12, 12) }, true);
      }
      g.items.tryStack(gp.item);
    } else if (gp.t === 'char') {
      const v = toss ?? this.vel;
      gp.char.letGo(v.length() > 1.5 ? v : null);
    }
  }

  /** Paused: show the hand where it really is without touching the simulation. */
  ghost(dt: number) {
    this.pos.copy(this.target);
    // Whatever the hand did during the pause was not a punch.
    this.hist.length = 0;
    this.vel.set(0, 0, 0);
    this.fingers(dt);
    if (!this.grip) {
      this.model.position.copy(this.target);
      this.model.quaternion.copy(this.targetQ);
    }
    this.skin.reach(this.elbow());
  }

  /** Best guess at where the player's elbow is, from the head and this hand. */
  private elbow() {
    const { head, forward } = g.player;
    const out = this.side ? 1 : -1;
    const flat = Math.hypot(forward.x, forward.z) || 1;
    const c = -forward.z / flat;
    const s = -forward.x / flat;
    // Shoulder, then the elbow on the circle both arm bones can reach, hanging down and a little out.
    const sh = _v.set(head.x + c * out * 0.18 + s * 0.05, head.y - 0.24, head.z - s * out * 0.18 + c * 0.05);
    const to = _v2.copy(this.model.position).sub(sh);
    const d = clamp(to.length(), 0.05, 0.56);
    to.normalize();
    const drop = new THREE.Vector3(c * out * 0.35, -1, -s * out * 0.35);
    drop.addScaledVector(to, -drop.dot(to)).normalize();
    return sh.addScaledVector(to, d / 2).addScaledVector(drop, Math.sqrt(Math.max(0, 0.29 ** 2 - (d / 2) ** 2)));
  }

  sync(dt: number) {
    const b = this.ent.body;
    this.pos.copy(b.translation() as THREE.Vector3);
    this.quat.copy(this.targetQ);
    // Visually lag a touch when blocked, but never show the hand far from where the player's real one is.
    this.model.position.copy(this.grip && this.grip.t !== 'climb' ? this.target : this.pos);
    if (this.grip?.t === 'door') this.grip.door.handle(this.model.position);
    if (this.grip?.t === 'item' && this.grip.item.ent && !this.grip.item.gone) {
      _m.copy(this.grip.rel).invert().premultiply(this.grip.item.m).decompose(this.model.position, this.model.quaternion, _v);
    } else {
      if (this.grip?.t === 'climb') this.model.position.copy(this.grip.at);
      this.model.quaternion.copy(this.quat);
    }
    this.model.updateMatrix();
    this.skin.reach(this.elbow());
    this.fingers(dt);
    this.model.visible = g.player.input.xr ? g.player.input.hands[this.side].tracked : true;
  }
  private fingers(dt: number) {
    const gp = this.grip;
    if (!gp) return this.skin.pose(Math.max(this.squeeze, this.index * 0.5), this.index, this.squeeze, dt);
    // Wrap around what is held: fat things keep the hand open, handles close it.
    let c = 0.62;
    if (gp.t === 'item') {
      const d = gp.item.def;
      const half = d.shape.t === 'box' ? Math.min(d.shape.w, d.shape.d) / 2 : d.shape.r;
      c = d.grip ? 0.8 : clamp(0.86 - half * 7.5, 0.18, 0.8);
      if (d.id === 'gun' || d.id === 'extinguisher') return this.skin.pose(0.7, 0.4 + this.index * 0.35, c, dt);
    } else if (gp.t === 'climb') c = 0.4;
    else if (gp.t === 'door') c = 0.75;
    this.skin.pose(c * 0.8, c, c, dt);
  }
}
