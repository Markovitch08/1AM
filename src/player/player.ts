import * as THREE from 'three';
import { g } from '../core/ctx';
import { L } from '../core/physics';
import { clamp, damp, dist2, inBox, smooth, UP, type V3 } from '../core/util';
import type { Swing } from '../world/swing';
import type { Item } from '../world/items';
import { inPit, SPAWN, VAULTS, type Rect } from '../world/layout';
import { Hand } from './hand';
import { Input } from './input';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export interface Settings {
  snapTurn: boolean;
  comfort: boolean;
  height: number;
  volume: number;
  /** The marker that points at the next job: until learned, all the time, or never. */
  guide: 'auto' | 'always' | 'off';
}

/** Items whose trigger does something. */
const TOOLS = new Set(['ketchup', 'mustard', 'extinguisher', 'gun']);
const WEAPONS = new Set(['bat', 'club', 'crowbar', 'katana', 'sledge', 'pan', 'fish', 'spatula', 'wetsign', 'beer', 'trash', 'radio']);

export class Player {
  rig = new THREE.Group();
  input: Input;
  hands: [Hand, Hand];
  head = new THREE.Vector3(0, 1.62, SPAWN.z);
  forward = new THREE.Vector3(0, 0, -1);
  /** Floor position under the head. */
  pos = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
  health = 100;
  down = 0;
  settings: Settings = { snapTurn: true, comfort: true, height: 0, volume: 0.8, guide: 'auto' };
  /** False while a menu owns the desktop mouse or a cutscene has control. */
  control = true;
  private hurtAt = -9;
  private vault: { t: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  private veil: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private red = 0;
  private black = 0;
  private tunnel = 0;
  private yaw = 0;
  private stepT = 0;
  // Desktop hand animation.
  private jab = [9, 9];
  private lastJab = 0;
  private aimDot: THREE.Mesh;
  hint = '';

  constructor(el: HTMLElement) {
    this.input = new Input(el);
    g.scene.add(this.rig);
    this.rig.add(g.camera);
    this.rig.position.set(SPAWN.x, 0, SPAWN.z);
    this.hands = [new Hand(0), new Hand(1)];
    this.veil = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { red: { value: 0 }, black: { value: 0 }, tunnel: { value: 0 } },
        vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `
          varying vec3 d; uniform float red, black, tunnel;
          void main(){
            float a = acos(clamp(-normalize(d).z, -1., 1.));
            float edge = smoothstep(.25, .95, a);
            float t = tunnel * smoothstep(.5, .72, a);
            float alpha = max(max(edge * red, black), t);
            gl_FragColor = vec4(mix(vec3(.75,.03,.05), vec3(.01,.012,.02), max(black, t) / max(alpha, .001)), alpha);
          }`,
      }),
    );
    this.veil.renderOrder = 50;
    this.veil.frustumCulled = false;
    g.camera.add(this.veil);
    this.aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.8, toneMapped: false }));
    this.aimDot.position.z = -0.45;
    this.aimDot.renderOrder = 60;
    g.camera.add(this.aimDot);
    this.load();
  }

  private load() {
    try {
      Object.assign(this.settings, JSON.parse(localStorage.getItem('1am.settings') ?? '{}'));
    } catch {
      /* Corrupt or blocked storage: keep the defaults. */
    }
  }
  saveSettings() {
    try {
      localStorage.setItem('1am.settings', JSON.stringify(this.settings));
    } catch {
      /* Private browsing. */
    }
    g.sfx.setVolume(this.settings.volume);
  }

  get inPit() {
    return inPit(this.pos.x, this.pos.z);
  }
  get vaulting() {
    return !!this.vault;
  }

  /** Put the player back behind the counter, facing the door. */
  toSpawn() {
    this.yaw = 0;
    this.input.yaw = 0;
    this.input.pitch = -0.12;
    this.vault = null;
    for (const h of this.hands) h.let();
    this.rig.rotation.y = 0;
    this.rig.position.set(SPAWN.x, this.settings.height, SPAWN.z);
    if (this.input.xr) {
      // Centre the real head on the spot, whatever corner of the room they are in.
      this.rig.position.x -= this.input.headP.x;
      this.rig.position.z -= this.input.headP.z;
    }
    this.pose();
    this.warp();
  }
  /** Coming back from the landing page, possibly in or out of a headset: stand where we were standing. */
  resume() {
    const { x, z } = this.pos;
    if (!this.input.xr) this.input.yaw = this.yaw;
    this.rig.position.y = this.settings.height;
    this.vault = null;
    this.pose();
    this.rig.position.x += x - this.pos.x;
    this.rig.position.z += z - this.pos.z;
    this.pose();
    this.warp();
  }
  private warp() {
    this.handTargets(0.016);
    for (const h of this.hands) h.warp();
  }

  private pose() {
    const i = this.input;
    this.rig.updateMatrixWorld(true);
    this.head.copy(i.headP).applyMatrix4(this.rig.matrixWorld);
    _q.setFromRotationMatrix(this.rig.matrixWorld).multiply(i.headQ);
    this.forward.set(0, 0, -1).applyQuaternion(_q);
    this.pos.set(this.head.x, 0, this.head.z);
  }

  dropItem(it: Item) {
    for (const h of this.hands) if (h.grip?.t === 'item' && h.grip.item === it) h.let();
  }

  // ---- Damage ----
  hurt(dmg: number, from: V3) {
    if (this.down > 0 || !g.director.playing) return;
    this.health -= dmg * g.director.tune.dmg;
    this.hurtAt = g.time;
    this.red = Math.min(1, this.red + 0.35 + dmg / 40);
    this.input.pulse(0, 0.9, 120);
    this.input.pulse(1, 0.9, 120);
    g.sfx.punch(this.head, clamp(dmg / 14, 0.5, 1.2));
    _v.set(this.head.x - from.x, 0, this.head.z - from.z).normalize();
    if (this.health <= 0) {
      this.health = 0;
      this.down = 4;
      for (const h of this.hands) h.let();
      g.sfx.sting();
      g.director.playerDown();
    }
  }

  // ---- Movement ----
  private shift(dx: number, dz: number) {
    const to = g.nav.slide(this.pos.x, this.pos.z, dx, dz, 0.2);
    const nx = clamp(to.x, -12, 12);
    const nz = clamp(to.z, -14.5, 6.5);
    this.rig.position.x += nx - this.pos.x;
    this.rig.position.z += nz - this.pos.z;
    this.pose();
  }

  private nearCounter(): Rect | null {
    let best: Rect | null = null;
    let bd = 0.75;
    for (const r of VAULTS) {
      const ox = Math.max(0, Math.abs(this.pos.x - r.x) - r.w / 2);
      const oz = Math.max(0, Math.abs(this.pos.z - r.z) - r.d / 2);
      // Prefer the counter being looked at.
      const d = Math.hypot(ox, oz) - 0.25 * Math.max(0, _v.set(r.x - this.pos.x, 0, r.z - this.pos.z).normalize().dot(this.forward));
      if (d < bd) [bd, best] = [d, r];
    }
    return best;
  }

  private startVault(r: Rect) {
    const alongX = r.w > r.d;
    const from = this.rig.position.clone();
    const to = from.clone();
    if (alongX) {
      const side = this.pos.z > r.z ? -1 : 1;
      to.z += r.z + side * (r.d / 2 + 0.42) - this.pos.z;
      to.x += clamp(this.pos.x, r.x - r.w / 2 + 0.8, r.x + r.w / 2 - 0.8) - this.pos.x;
    } else {
      const side = this.pos.x > r.x ? -1 : 1;
      to.x += r.x + side * (r.w / 2 + 0.42) - this.pos.x;
      to.z += clamp(this.pos.z, 2.2, 3.1) - this.pos.z;
    }
    to.y = this.settings.height;
    this.vault = { t: 0, from, to };
    for (const h of this.hands) if (h.grip?.t === 'climb') h.let();
    g.sfx.whoosh(this.head, 1.4);
    g.director.vaulted();
  }

  update(dt: number) {
    const i = this.input;
    const free = this.control && this.down <= 0;

    // Turning.
    if (!i.xr) this.yaw = i.yaw;
    else if (free) {
      let a = 0;
      if (this.settings.snapTurn) a = -i.turn * (Math.PI / 4);
      else a = -i.smoothTurn * dt * 2.4;
      if (a) {
        _v.copy(this.rig.position).sub(_w.set(this.pos.x, 0, this.pos.z)).applyAxisAngle(UP, a);
        this.rig.position.set(this.pos.x + _v.x, this.rig.position.y, this.pos.z + _v.z);
        this.yaw += a;
        this.rig.rotation.y = this.yaw;
        this.pose();
        this.warp();
      }
    }
    this.rig.rotation.y = this.yaw;
    if (!i.xr) {
      // On desktop the rig pivots on the player, so no offset to correct.
      g.camera.position.copy(i.headP);
      g.camera.quaternion.copy(i.headQ);
    }
    this.pose();

    let speed = 0;
    if (this.vault) {
      const v = this.vault;
      v.t += dt / 0.55;
      const k = smooth(0, 1, v.t);
      this.rig.position.lerpVectors(v.from, v.to, k);
      this.rig.position.y = this.settings.height + Math.sin(Math.min(1, v.t) * Math.PI) * 0.85;
      speed = 3;
      this.pose();
      if (v.t >= 1) {
        this.vault = null;
        this.rig.position.y = this.settings.height;
        g.sfx.clack({ x: this.pos.x, y: 0, z: this.pos.z }, 6, true);
        i.pulse(0, 0.5, 60);
        i.pulse(1, 0.5, 60);
        this.pose();
      }
    } else if (free) {
      if (i.move.lengthSq() > 0) {
        const v = i.sprint ? 4 : 2.3;
        const f = _v.copy(this.forward).setY(0);
        if (f.lengthSq() < 0.01) f.set(0, 0, -1).applyAxisAngle(UP, this.yaw);
        f.normalize();
        const rx = -f.z;
        const rz = f.x;
        const dx = (rx * i.move.x - f.x * i.move.y) * v * dt;
        const dz = (rz * i.move.x - f.z * i.move.y) * v * dt;
        this.shift(dx, dz);
        speed = v * i.move.length();
        this.stepT += speed * dt;
        if (this.stepT > 1.1) {
          this.stepT = 0;
          g.sfx.clack({ x: this.pos.x, y: 0, z: this.pos.z }, 0.9, true);
        }
      }
      if (i.jump) {
        const r = this.nearCounter();
        if (r) this.startVault(r);
      }
      this.climb(dt);
    }

    this.handTargets(dt);
    if (free) this.grips(dt);
    for (const h of this.hands) h.drive(dt);

    // Health, veil.
    if (this.down > 0) {
      this.down -= dt;
      if (this.down <= 0) {
        this.health = 100;
        this.red = 0;
        this.toSpawn();
        g.director.playerUp();
      }
    } else if (g.time - this.hurtAt > g.director.tune.healDelay) this.health = Math.min(100, this.health + dt * g.director.tune.heal);
    const low = clamp((55 - this.health) / 55, 0, 1) * (0.42 + 0.16 * Math.sin(g.time * 5));
    this.red += (low - this.red) * damp(2.6, dt);
    const fade = this.down > 0 ? smooth(4, 3.2, this.down) * smooth(0, 0.8, this.down) : 0;
    this.black += ((this.down > 0 ? Math.max(0.0, fade) : 0) - this.black) * damp(9, dt);
    this.tunnel += ((i.xr && this.settings.comfort && speed > 0.4 ? clamp(speed / 3.4, 0.45, 1) : 0) - this.tunnel) * damp(8, dt);
    const u = this.veil.material.uniforms;
    u.red.value = this.red;
    u.black.value = this.black;
    u.tunnel.value = this.tunnel;
    this.veil.visible = this.red + this.black + this.tunnel > 0.01;
    this.aimDot.visible = !i.xr && i.locked;
  }

  /** Hauling yourself over the counter: the rig moves opposite to the gripping hand. */
  private climb(dt: number) {
    let any = false;
    for (const h of this.hands) {
      if (h.grip?.t !== 'climb') continue;
      any = true;
      this.handTargets(dt);
      _w.copy(h.grip.at).sub(h.target);
      const y = clamp(this.rig.position.y - this.settings.height + _w.y, 0, 1.1);
      this.rig.position.y = this.settings.height + y;
      const bx = this.pos.x;
      const bz = this.pos.z;
      this.shift(clamp(_w.x, -0.2, 0.2), clamp(_w.z, -0.2, 0.2));
      // Whatever pull is left over is the counter pushing back: that is the player asking to go over it.
      const left = Math.hypot(_w.x - (this.pos.x - bx), _w.z - (this.pos.z - bz));
      if (y > 0.2 || left > 0.24) {
        this.startVault(h.grip.rect);
        return;
      }
    }
    if (!any && this.rig.position.y !== this.settings.height) {
      this.rig.position.y += (this.settings.height - this.rig.position.y) * damp(14, dt);
      if (Math.abs(this.rig.position.y - this.settings.height) < 0.002) this.rig.position.y = this.settings.height;
      this.pose();
    }
  }

  // ---- Hands ----
  private handTargets(dt: number) {
    const i = this.input;
    if (i.xr) {
      this.hands.forEach((h, s) => {
        const src = i.hands[s];
        if (!src.tracked) return;
        h.target.copy(src.p).applyMatrix4(this.rig.matrixWorld);
        h.targetQ.setFromRotationMatrix(this.rig.matrixWorld).multiply(src.q);
        h.squeeze = src.squeeze;
        h.index = src.pull;
      });
      return;
    }
    // Desktop: hands hover at the bottom of the view and lash out on click.
    _q.setFromRotationMatrix(this.rig.matrixWorld).multiply(i.headQ);
    this.hands.forEach((h, s) => {
      this.jab[s] += dt;
      const t = this.jab[s];
      const sx = s ? 1 : -1;
      const gp = h.grip;
      const weapon = gp?.t === 'item' && WEAPONS.has(gp.item.def.id);
      const p = _v.set(sx * 0.25, -0.3 + Math.sin(g.time * 2 + s) * 0.006, -0.46);
      // Out of the way of the menu.
      if (g.director.board.open) p.y -= 0.22;
      _e.set(0.35, sx * 0.12, sx * -0.1);
      const out = t < 0.1 ? t / 0.1 : Math.max(0, 1 - (t - 0.1) / 0.2);
      if (gp?.t === 'char') p.set(sx * 0.12, -0.12, -0.72);
      else if (weapon) {
        // Over-the-shoulder swing.
        const w = t < 0.09 ? -t / 0.09 : t < 0.24 ? -1 + ((t - 0.09) / 0.15) * 2.4 : Math.max(0, 1.4 * (1 - (t - 0.24) / 0.25));
        p.set(sx * (0.3 - Math.max(0, w) * 0.3), -0.24 + (w < 0 ? -w * 0.3 : -w * 0.02), -0.46 - Math.max(0, w) * 0.36 - Math.min(0, w) * 0.2);
        _e.set(0.35 - w * 1.15, 0, sx * -0.2 + Math.max(0, w) * sx * 0.4);
      } else if (gp?.t === 'item') {
        p.set(sx * 0.2, -0.2, -0.52);
        _e.set(0, 0, 0);
        const id = gp.item.def.id;
        if (id === 'gun' || id === 'extinguisher') p.set(sx * 0.16, -0.2, -0.45);
        if ((id === 'ketchup' || id === 'mustard') && i.lmb) {
          // Tip the bottle over whatever is being looked at.
          _e.set(-2.2, 0, 0);
          p.set(sx * 0.03, -0.02, -0.56);
        }
      } else {
        p.x -= sx * out * 0.2;
        p.y += out * 0.22;
        p.z -= out * 0.5;
        _e.x -= out * 0.35;
      }
      h.target.copy(p).applyQuaternion(_q).add(this.head);
      h.targetQ.copy(_q).multiply(_w4.setFromEuler(_e));
      h.squeeze = h.index = out > 0.05 || i.lmb ? 1 : 0;
    });
  }

  private aimOf(it: Item, h: Hand) {
    const o = new THREE.Vector3();
    const d = new THREE.Vector3();
    const id = it.def.id;
    if (id === 'gun' || id === 'extinguisher') {
      d.set(0, 0, -1).transformDirection(it.m);
      o.set(0, id === 'gun' ? 0.06 : 0.17, id === 'gun' ? -0.11 : -0.2).applyMatrix4(it.m);
      if (!this.input.xr) {
        // Aim where the crosshair is, not where the nozzle happens to point.
        const hit = g.physics.cast(this.head, this.forward, 9, ((0xffff << 16) | (0xffff & ~(L.HELD | L.HAND))) >>> 0);
        d.copy(this.head).addScaledVector(this.forward, hit?.t ?? 9).sub(o).normalize();
      }
    } else {
      d.set(0, 1, 0).transformDirection(it.m);
      o.set(0, 0.115, 0).applyMatrix4(it.m);
    }
    void h;
    return { o, d };
  }

  /** While paused: track hands and let them press menu buttons, nothing else. */
  menuOnly(dt: number) {
    const i = this.input;
    if (!i.xr) {
      this.yaw = i.yaw;
      this.rig.rotation.y = this.yaw;
      g.camera.position.copy(i.headP);
      g.camera.quaternion.copy(i.headQ);
    }
    this.pose();
    this.handTargets(dt);
    for (const h of this.hands) {
      h.ghost(dt);
      if (i.xr) g.director.touch(h);
    }
    if (!i.xr) {
      const m = g.director.menuAt(this.head, this.forward);
      if (m && (i.lmbDown || i.rmbDown)) m.press();
    }
  }

  private grips(dt: number) {
    const i = this.input;
    if (i.xr) {
      this.hands.forEach((h, s) => {
        const src = i.hands[s];
        if (src.gripDown && !h.grip) h.grab();
        // Not just on the release frame: that can happen while paused.
        else if (!src.grip && h.grip) h.let();
        const gp = h.grip;
        if (src.trig && gp?.t === 'item' && TOOLS.has(gp.item.def.id)) {
          g.stations.useTool(gp.item, src.trigDown, this.aimOf(gp.item, h), dt);
          if (gp.item.def.id !== 'gun' || src.trigDown) h.pulse(0.25, 20);
        }
        for (const b of g.stations.buttons) b.touch(h, h.pos);
        g.director.touch(h);
      });
      return;
    }

    if (!i.locked) return;
    const menu = g.director.menuAt(this.head, this.forward);
    if (menu && (i.lmbDown || i.rmbDown)) {
      this.hint = '';
      menu.press();
      return;
    }
    const R = this.hands[1];
    const gp = R.grip;
    this.hint = this.lookHint();
    if (i.drop && gp) R.let();
    else if (gp?.t === 'item') {
      const id = gp.item.def.id;
      if (TOOLS.has(id)) {
        if (i.lmb) g.stations.useTool(gp.item, i.lmbDown, this.aimOf(gp.item, R), dt);
      } else if (i.lmbDown) {
        if (WEAPONS.has(id)) this.jab[1] = 0;
        else {
          _v.copy(this.forward).multiplyScalar(10);
          _v.y += 1.4;
          R.let(_v.clone());
          g.sfx.whoosh(this.head, 1);
        }
      }
      if (i.rmbDown) this.putDown(R);
    } else if (gp?.t === 'char' || gp?.t === 'furn') {
      if (i.lmbDown) {
        _v.copy(this.forward).multiplyScalar(gp.t === 'char' ? 9.5 : 6);
        _v.y += 2;
        if (gp.t === 'furn') gp.furn.ent.body.applyImpulseAtPoint(_v.clone().multiplyScalar(gp.furn.ent.body.mass() * 0.8), R.pos, true);
        R.let(_v.clone());
        g.sfx.whoosh(this.head, 1.3);
      } else if (i.rmbDown) R.let();
    } else {
      if (i.lmbDown && this.jab[this.lastJab] > 0.12) {
        this.lastJab = 1 - this.lastJab;
        this.jab[this.lastJab] = 0;
      }
      if (i.rmbDown) this.reach(R);
    }
  }

  /** Desktop: what the crosshair is on, in order of priority. */
  private look(): { t: 'button' | 'door' | 'bin' | 'item' | 'char' | 'furn'; ref: any; part?: number; p: THREE.Vector3; name: string } | null {
    const o = this.head;
    const d = this.forward;
    const along = (p: V3) => {
      _w.set(p.x - o.x, p.y - o.y, p.z - o.z);
      const t = _w.dot(d);
      return { t, off: t < 0 ? 9 : _w.addScaledVector(d, -t).length() };
    };
    for (const b of g.stations.buttons) {
      const a = along(b.pos);
      if (a.t < 2.6 && a.off < b.radius * 0.75) return { t: 'button', ref: b, p: b.pos, name: b.hint };
    }
    let door: Swing | null = null;
    let dt = 2.6;
    for (const s of g.stations.doors) {
      const t = s.hit(o, d);
      if (t !== null && t < dt) [door, dt] = [s, t];
    }
    const swing = door && ({ t: 'door', ref: door, p: o.clone().addScaledVector(d, dt), name: `${door.open ? 'close' : 'open'} ${door.name}` } as const);
    // A shut door is in front of whatever is behind it.
    if (swing && !door!.open) return swing;
    let best: Item | null = null;
    let bs = 0.1;
    for (const it of g.items.all) {
      if (it.held || it.parent || it.carrier) continue;
      const a = along(it.pos);
      if (a.t > 2.8 || a.t < 0) continue;
      const s = a.off - (it.def.shape.t === 'box' ? Math.min(it.def.shape.w, it.def.shape.h) : it.def.shape.r) * 0.6 + a.t * 0.01;
      if (s < bs) [bs, best] = [s, it];
    }
    for (const b of g.stations.bins) {
      const a = along(b.pos);
      if (a.t < 2.6 && a.off < 0.14 && !(best && inBox(best.pos, b.zone))) return { t: 'bin', ref: b, p: b.pos, name: b.id };
    }
    if (best) return { t: 'item', ref: best, p: best.pos, name: best.label };
    if (swing) return swing;
    const hit = g.physics.cast(o, d, 2.3, ((0xffff << 16) | L.CHARS | L.FURN | L.STATIC) >>> 0);
    const e = hit?.ent;
    if (e && (e.type === 'char' || e.type === 'furn')) {
      const p = o.clone().addScaledVector(d, hit!.t);
      return { t: e.type, ref: e.ref, part: e.part, p, name: e.type === 'char' ? `grab ${e.ref.name}` : 'grab' };
    }
    return null;
  }
  private lookHint() {
    const l = this.look();
    if (l) return l.name;
    return this.nearCounter() && !this.vault ? 'Space: vault' : '';
  }

  private reach(h: Hand) {
    const l = this.look();
    if (!l) return;
    this.jab[1] = 0.05;
    if (l.t === 'button') l.ref.press();
    else if (l.t === 'door') l.ref.toggle();
    else if (l.t === 'bin') {
      h.holdItem(g.items.spawn(l.ref.id, h.pos), true);
      g.sfx.pop(h.pos);
    } else if (l.t === 'item') h.holdItem(l.ref, true);
    else if (l.t === 'char') h.holdChar(l.ref, l.part!, l.p);
    else if (l.t === 'furn') {
      const b = l.ref.ent.body;
      const t = b.translation();
      const r = b.rotation();
      h.grip = { t: 'furn', furn: l.ref, local: l.p.clone().sub(_v.set(t.x, t.y, t.z)).applyQuaternion(_q.set(-r.x, -r.y, -r.z, r.w)) };
    }
  }

  /** Desktop: set the held item down gently on whatever the crosshair is over. */
  private putDown(h: Hand) {
    const gp = h.grip;
    if (gp?.t !== 'item') return;
    const it = gp.item;
    const body = it.ent?.body;
    const hit = g.physics.cast(this.head, this.forward, 2.6, ((0xffff << 16) | L.STATIC | L.PROP | L.FURN) >>> 0, body);
    if (!hit || !body) {
      h.let();
      return;
    }
    const p = this.head.clone().addScaledVector(this.forward, hit.t - 0.02);
    const s = it.def.shape;
    const half = s.t === 'ball' ? s.r : s.h / 2;
    p.y += half + 0.02 + (it.stack.length ? 0.01 : 0);
    body.setTranslation(p, true);
    body.setRotation(_q.setFromAxisAngle(UP, this.yaw), true);
    it.pos.copy(p);
    it.m.compose(p, _q, new THREE.Vector3(1, 1, 1));
    h.let(new THREE.Vector3(0, -0.2, 0));
    if (!it.gone && it.ent) it.ent.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Distance from a point to the player's body, treated as a head ball on a torso column. */
  bodyDist(p: V3) {
    const y = clamp(p.y, 0.3, this.head.y);
    return Math.hypot(p.x - this.head.x, p.y - y, p.z - this.head.z);
  }
  dist(x: number, z: number) {
    return dist2(x, z, this.pos.x, this.pos.z);
  }

  syncHands(dt: number) {
    for (const h of this.hands) h.sync(dt);
  }
}
const _w4 = new THREE.Quaternion();

