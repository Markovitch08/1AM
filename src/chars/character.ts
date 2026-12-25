import * as THREE from 'three';
import { g } from '../core/ctx';
import { clamp, damp, rand, smooth, wrapPi, type V3 } from '../core/util';
import type { Hand } from '../player/hand';
import type { Item } from '../world/items';
import { inPit } from '../world/layout';
import type { Pt } from '../world/nav';
import { P, type Expr, type Look } from './look';
import { ACT_TIME, animate, newPose, STRIKE, type Act, type Stance } from './pose';
import { Rig } from './rig';

export type HitSource = 'fist' | 'item' | 'world' | 'blast' | 'heat' | 'char';
export type Body = 'up' | 'down' | 'rising' | 'out';

/** What decides what a character does. The character itself only knows how. */
export interface Brain {
  think(dt: number): void;
  hurt(dmg: number, src: HitSource, part: number): void;
  out(): void;
  grabbed(): void;
  /** Took a punch on the arms instead of the face. */
  blocked?(): void;
  /** Back on its feet, or out of the player's hands. */
  loose?(): void;
  sauced?(id: string): void;
  scanned?(): void;
  /** Out of health. Return true to refuse to go down as this character. */
  lastStand?(): boolean;
  /** Which kind of creature this is, if it is one. */
  readonly kind?: string;
}

export interface CharSpec {
  name: string;
  look: Look;
  human: boolean;
  hp: number;
  speed: number;
  pitch: number;
  stance: Stance;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
/** How much of its strength each part gives up when limp: torso, head, arms, legs. */
const SLACK = [0.42, 0.72, 0.6, 0.7, 0.6, 0.7, 0.42, 0.45, 0.42, 0.45];

export class Character {
  rig: Rig;
  brain!: Brain;
  name: string;
  human: boolean;
  hp: number;
  maxHp: number;
  speed: number;
  pitch: number;
  stance: Stance;
  /** Root position on the floor. */
  pos = new THREE.Vector3();
  yaw = 0;
  body: Body = 'up';
  /** Still in the world. */
  alive = true;
  /** Ghosts between solid phases cannot be touched. */
  phased = false;
  frozen = false;
  mood: 'calm' | 'angry' | 'wrong' = 'calm';
  expr: Expr = 'calm';
  face: V3 | null = null;
  walkMul = 1;
  thrownAt = -9;
  /** How hard it is to move, 0 to 1. People have none; monsters stay on their feet and finish their swings. */
  heft = 0;
  /** How drunk it moves, 0 to 1: a ragdoll that is only just being held up, and only stiffens to throw a punch. */
  limp = 0;
  /** Small things people do that these do not. */
  tells = { still: false, mute: false, crook: 0, sideways: false };
  /** Body temperature, for the scan gun. */
  temp = 36.6;
  private glanceT = rand(2, 5);
  /** Until when it will not be put on the floor again by blows alone. */
  private steadyUntil = -9;
  private heldFor = 0;
  private freedAt = -9;
  lastHurt = -9;
  /** Ignore the world's pose drive while the player has hold of it. */
  private held = 0;
  private path: Pt[] = [];
  private goal: Pt | null = null;
  private repath = 0;
  /** Where it last got somewhere, and how long it has been trying to walk since. */
  private mark: Pt = { x: 0, z: 0 };
  private jam = 0;
  private walked = rand(9);
  private speedNow = 0;
  private act: Act = 'none';
  private actT = 0;
  private rate = 1;
  /** Keep facing its target while it moves, instead of turning to walk. */
  strafe = false;
  private downT = 0;
  private rise = 1;
  private stun = 0;
  private wobble = 0;
  private hurtT = 0;
  private talkT = 0;
  private blinkT = rand(1, 4);
  private pose = newPose();
  private headYaw = 0;
  private headPitch = 0;
  private hop: { t: number; from: Pt; to: Pt } | null = null;
  private lastHit = new Map<string, number>();
  private struck = false;
  readonly seed = rand(10);
  readonly eyes: boolean;

  constructor(readonly slot: number, spec: CharSpec, at: Pt, yaw: number, eyes = false) {
    this.name = spec.name;
    this.human = spec.human;
    this.hp = this.maxHp = spec.hp;
    this.speed = spec.speed;
    this.pitch = spec.pitch;
    this.stance = spec.stance;
    this.pos.set(at.x, 0, at.z);
    this.yaw = yaw;
    this.eyes = eyes;
    this.rig = new Rig(this, slot, spec.look, this.pos, yaw, eyes);
  }

  get out() {
    return this.body === 'out';
  }
  get standing() {
    return this.body === 'up';
  }
  get busy() {
    return this.act !== 'none' || !!this.hop;
  }
  get acting() {
    return this.act;
  }
  /** 0 to 1 through the current action. */
  get actK() {
    return this.act === 'none' ? 0 : this.actT / ACT_TIME[this.act];
  }
  get reach() {
    return this.rig.dims.ua + this.rig.dims.la + 0.3;
  }
  get inPit() {
    return inPit(this.pos.x, this.pos.z);
  }
  get flying() {
    return g.time - this.thrownAt < 1.6;
  }

  // ---- Orders from the brain ----
  goTo(p: Pt | null) {
    if (p && this.goal && Math.hypot(p.x - this.goal.x, p.z - this.goal.z) < 0.15) return;
    this.goal = p && { x: p.x, z: p.z };
    this.repath = 0;
    if (!p) this.path = [];
  }
  /** False when there is no walkable route. */
  canReach(p: Pt) {
    return g.nav.path(this.pos, p) !== null;
  }
  near(p: Pt, d: number) {
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < d;
  }
  /** `rate` above 1 plays it faster: the follow-ups in a string of blows. */
  play(a: Act, rate = 1) {
    if (!this.standing || this.hop) return;
    this.act = a;
    this.rate = rate;
    this.actT = 0;
    this.struck = false;
  }
  /** Pull out of whatever it was doing. */
  cancel() {
    if (!this.hop) this.act = 'none';
  }
  /** True once per swing, the first time it is asked during the strike window. */
  strikeOnce() {
    if (this.struck) return false;
    this.struck = true;
    return true;
  }
  jump(to: Pt) {
    this.act = 'vault';
    this.rate = 1;
    this.actT = 0;
    this.hop = { t: 0, from: { x: this.pos.x, z: this.pos.z }, to };
    this.goTo(null);
  }
  say(text: string, o: { mood?: Character['mood']; secs?: number } = {}) {
    if (!text || this.out) return;
    const mood = o.mood ?? this.mood;
    const len = g.sfx.babble(this.head(_v), text, this.pitch, mood);
    this.talkT = len;
    g.ui.say(this, text, o.secs ?? clamp(1.6 + text.length * 0.052, 2.2, 6.5), mood, this.name);
  }
  get talking() {
    return this.talkT > 0;
  }
  head(out: THREE.Vector3) {
    return out.copy(this.rig.pos[P.HEAD]);
  }

  /** Swap to a different body on the spot. */
  morph(look: Look, spec: Partial<CharSpec>, eyes = this.eyes) {
    const at = this.pos.clone();
    this.rig.dispose();
    this.rig = new Rig(this, this.slot, look, at, this.yaw, eyes);
    this.body = 'up';
    this.rise = 1;
    this.stun = 0;
    this.battered = 0;
    Object.assign(this, spec);
    if (spec.hp) this.maxHp = spec.hp;
  }

  // ---- Taking it ----
  hit(part: number, dmg: number, dir: V3, power: number, src: HitSource) {
    if (this.phased || !this.alive) return false;
    const key = src;
    if (g.time - (this.lastHit.get(key) ?? -9) < (src === 'world' ? 0.3 : 0.11)) return false;
    this.lastHit.set(key, g.time);
    const head = part === P.HEAD;
    if (head) dmg *= 1.45;
    const p = this.rig.pos[part];
    // Arms up covers the head and nothing else, and a proper haymaker goes through it.
    const blocked = this.act === 'guard' && part >= P.HEAD && part <= P.LAR && ((src === 'fist' && power < 0.95) || (src === 'item' && this.heft > 0 && power < 1.7));
    if (blocked) {
      dmg *= src === 'fist' ? 0.3 : 0.45;
      power *= 0.35;
    }
    const strong = clamp(power, 0.1, 1.6);

    // The struck part goes slack first and the slack spreads.
    const m = this.rig.muscle;
    for (let i = 0; i < m.length; i++) {
      const link = i === part ? 1 : i === 0 || part === 0 ? 0.6 : 0.25;
      m[i] = Math.min(m[i], 1 - clamp(strong * link * (1 - this.heft * 0.45), 0, 0.92));
    }
    _v.set(dir.x, dir.y, dir.z).normalize();
    if (src !== 'world' && src !== 'heat') {
      const b = this.rig.bodies[part];
      const lv = b.linvel();
      const k = strong * (this.standing ? 3.6 * (1 - this.heft * 0.7) : 5 * (1 - this.heft * 0.35));
      b.setLinvel({ x: lv.x + _v.x * k, y: lv.y + _v.y * k + strong * 0.6, z: lv.z + _v.z * k }, true);
      const t = this.rig.bodies[0];
      const tv = t.linvel();
      t.setLinvel({ x: tv.x + _v.x * k * 0.45, y: tv.y + 0.2, z: tv.z + _v.z * k * 0.45 }, true);
    }

    if (this.human) {
      g.fx.emit('spark', p, 5 + Math.round(strong * 8), 0xffe14f, 2 + strong * 2);
    } else {
      g.fx.emit('goo', p, 4 + Math.round(strong * 9), this.goo, 1.4 + strong * 2, _w.copy(_v).multiplyScalar(0.8));
      if (strong > 0.7) g.fx.emit('spark', p, 5, 0xffffff, 3);
    }
    this.hurtT = 0.4;
    this.wobble = Math.min(1, this.wobble + strong * 0.35);
    if (this.out) return true;

    this.lastHurt = g.time;
    this.hp -= dmg;
    this.stun += dmg;
    if (this.hp <= 0) {
      if (this.brain.lastStand?.()) return true;
      this.knockOut(_v, strong);
      return true;
    }
    const tough = this.maxHp * (0.42 + this.heft * 0.35) + 6;
    // Too far into the swing to be talked out of it by anything but a haymaker.
    const committed = this.heft > 0 && !!STRIKE[this.act] && (this.act === 'lunge' || this.actK > 0.28 || strong < 0.45 + this.heft) && strong < 0.9 + this.heft * 1.5;
    if ((this.stun > tough && g.time > this.steadyUntil) || src === 'blast' || (src === 'world' && dmg > 7)) this.knockDown(1.3 + rand(0.7));
    else if (this.act !== 'vault' && !committed) this.act = strong > 0.45 ? 'none' : this.act;
    if (blocked) this.brain.blocked?.();
    else this.brain.hurt(dmg, src, part);
    return true;
  }
  goo = 0x7dff6a;

  knockDown(secs: number) {
    if (this.out) return;
    this.body = 'down';
    this.downT = Math.max(this.downT, secs * (1 - this.heft * 0.45));
    this.stun = 0;
    this.act = 'none';
    this.hop = null;
  }
  private knockOut(dir: THREE.Vector3, power: number) {
    this.body = 'out';
    this.emptyHands();
    this.act = 'none';
    this.hop = null;
    this.rig.muscle.fill(0);
    this.rig.push(_w.copy(dir).multiplyScalar(1.5 + power * 2).setY(1.2 + power));
    g.fx.slowmo = 0.42;
    g.ui.hush(this);
    this.brain.out();
  }
  /** Gentle continuous push (extinguisher, blasts of air). */
  shove(dir: V3, k: number) {
    _v.set(dir.x * k, dir.y * k * 0.5, dir.z * k);
    this.rig.push(_v);
    for (let i = 0; i < 10; i++) this.rig.muscle[i] = Math.max(0.2, this.rig.muscle[i] - k * 0.09);
    this.wobble = Math.min(1, this.wobble + k * 0.05);
    this.stun += k * 1.6 * (1 - this.heft * 0.5);
    if (this.stun > this.maxHp * 0.5) this.knockDown(1.4);
  }
  sauced(id: string) {
    this.brain.sauced?.(id);
  }

  grabbedBy(_h: Hand, part: number) {
    const fresh = this.held <= 0;
    // Grabbing it again straight after it got loose does not start the clock again.
    if (fresh) this.heldFor = g.time - this.freedAt < 3 ? this.grip * 0.6 : 0;
    this.held = 0.12;
    const m = this.rig.muscle;
    for (let i = 0; i < m.length; i++) m[i] = Math.min(m[i], i === part ? 0 : 0.16);
    if (this.standing || this.body === 'rising') {
      this.body = 'down';
      this.downT = 0.5;
      this.act = 'none';
      this.hop = null;
    }
    this.downT = Math.max(this.downT, 0.6);
    if (fresh && !this.out) this.brain.grabbed();
  }
  /** Seconds one of them can be held before it wrenches free. */
  private get grip() {
    return 2.6 - this.heft * 1.8;
  }
  private wrench() {
    this.freedAt = g.time;
    for (const h of g.player.hands) if (h.grip?.t === 'char' && h.grip.char === this) h.let(_w.set(0, 0, 0));
    this.held = 0;
    this.downT = 0.1;
    this.steadyUntil = g.time + 3;
    g.sfx.growl(this.pos, this.pitch * 1.3);
    this.brain.loose?.();
  }
  letGo(v: THREE.Vector3 | null) {
    this.held = 0;
    // The body may already be gone: popped, or swept up between nights.
    if (!v || !this.alive || !this.rig.live) return;
    // Thrown: the whole body leaves with the hand, with cartoon strength behind it.
    const k = clamp(v.length() * 1.75, 0, 13.5) * (1 - this.heft * 0.38);
    _v.copy(v).setLength(k);
    _v.y = _v.y * 0.7 + 1.5;
    this.rig.setVel(_v);
    this.rig.push(_w.set(0, 0, 0), 5);
    this.rig.setVel(_v);
    this.thrownAt = g.time;
    if (!this.out) this.knockDown(1.9);
    g.sfx.whoosh(this.pos, 1.4);
  }

  // ---- Every frame ----
  update(dt: number) {
    const torso = this.rig.pos[0];
    this.held -= dt;
    // Beaten half to death, it no longer has the strength.
    if (this.held > 0 && this.heft > 0.22 && !this.out && this.hp > this.maxHp * 0.35 && (this.heldFor += dt) > this.grip) this.wrench();
    this.hurtT -= dt;
    this.talkT -= dt;
    this.stun = Math.max(0, this.stun - dt * 7);
    this.wobble = Math.max(0, this.wobble - dt * 0.45);
    if (this.act !== 'none') {
      this.actT += dt * this.rate;
      if (this.actT >= ACT_TIME[this.act]) this.act = 'none';
    }

    if (this.body === 'out') {
      this.rig.limits(dt);
      this.pos.set(torso.x, 0, torso.z);
      this.faceUpdate(dt);
      return;
    }
    if (this.body === 'down') {
      const m = this.rig.muscle;
      for (let i = 0; i < m.length; i++) m[i] = Math.max(0, m[i] - dt * 7);
      this.rig.limits(dt);
      this.downT -= dt;
      this.pos.set(torso.x, 0, torso.z);
      this.speedNow = 0;
      const v = this.rig.bodies[0].linvel();
      if (this.downT <= 0 && this.held <= 0 && Math.hypot(v.x, v.y, v.z) < 1.4) {
        this.body = 'rising';
        this.rise = 0;
        // Stand up somewhere there is room to.
        const s = g.nav.path(this.pos, { x: this.pos.x + 0.01, z: this.pos.z });
        if (s?.length) this.pos.set(s[0].x, 0, s[0].z);
        m.fill(0.12);
      }
      if (torso.y < -3) this.rig.setVel(_v.set(0, 4, 0));
      this.faceUpdate(dt);
      return;
    }

    if (this.body === 'rising') {
      this.rise += dt / 0.9;
      if (this.rise >= 1) {
        this.body = 'up';
        if (this.heft > 0) this.steadyUntil = Math.max(this.steadyUntil, g.time + 2.5);
        this.brain.loose?.();
      }
    } else this.brain.think(dt);
    if (!this.rig.live) return;

    this.travel(dt);

    // Muscles recover; a body knocked off its mark drags its feet along with it.
    const m = this.rig.muscle;
    const cap = this.body === 'rising' ? smooth(0, 1, this.rise) : 1;
    // The drunk ones tense up for a swing and hang loose the rest of the time.
    const tense = !!STRIKE[this.act] || this.act === 'guard' || this.act === 'throw' || !!this.hop || this.frozen;
    for (let i = 0; i < m.length; i++) {
      const top = tense ? 1 : 1 - this.limp * SLACK[i];
      const back = this.body === 'rising' ? 1.3 : tense ? 4 : 1.7 - this.limp * 0.8;
      m[i] = Math.min(cap, Math.max(Math.min(m[i], top), Math.min(top, m[i] + dt * back)));
    }

    const yawTo = this.face ? Math.atan2(this.face.x - this.pos.x, this.face.z - this.pos.z) : this.yaw;
    const lookAt = g.player.head;
    const far = Math.hypot(lookAt.x - this.pos.x, lookAt.z - this.pos.z);
    // People look about: at the shelves, at their feet. What is pretending never takes its eyes off you, however far its neck has to go.
    this.glanceT -= dt;
    if (this.glanceT < -1.3) this.glanceT = rand(2.5, 6);
    const pretending = this.eyes && this.limp === 0;
    const away = !this.eyes && this.glanceT < 0 && !this.talking && this.stance !== 'fight';
    const watch = this.frozen ? 0 : pretending ? (far < 14 ? 1 : 0) : far < 5 ? 1 : 0;
    const neck = pretending ? 2 : 1.1;
    const wantYaw = away ? (this.seed % 2 < 1 ? 0.8 : -0.8) : watch ? clamp(wrapPi(Math.atan2(lookAt.x - this.pos.x, lookAt.z - this.pos.z) - this.yaw), -neck, neck) : 0;
    const wantPitch = watch ? clamp(-(lookAt.y - this.rig.pos[1].y) / Math.max(0.6, far), -0.6, 0.6) : 0;
    this.headYaw += (wantYaw - this.headYaw) * damp(6, dt);
    this.headPitch += (wantPitch - this.headPitch) * damp(6, dt);
    if (!this.frozen && (this.speedNow < 0.3 || this.strafe || this.act !== 'none')) this.yaw += wrapPi(yawTo - this.yaw) * damp(7, dt);

    animate(this.pose, {
      t: this.frozen || (this.tells.still && !this.talking) ? 0 : g.time,
      seed: this.seed,
      stance: this.frozen ? 'frozen' : this.stance,
      walk: this.walked,
      speed: this.speedNow / this.rig.dims.s,
      act: this.act,
      actT: this.actT,
      headYaw: this.headYaw,
      headPitch: this.headPitch,
      talking: this.talking,
      wobble: this.wobble,
      drunk: this.frozen || this.body !== 'up' ? 0 : this.limp * (tense ? 0.3 : 1),
      neck,
    });
    this.pose.tilt += this.tells.crook;
    this.rig.solve(this.pose, this.pos, this.yaw);
    this.rig.drive(dt, 1);
    this.faceUpdate(dt);
  }

  /** After the physics step: let shoves move the feet. */
  settle(dt: number) {
    this.rig.sync();
    if (this.body !== 'up' && this.body !== 'rising') return;
    const t = this.rig.pos[0];
    const e = this.rig.target0;
    const dx = t.x - e.x;
    const dz = t.z - e.z;
    if (this.hop) return;
    const d = Math.hypot(dx, dz);
    if (d > 0.04) {
      const k = damp(9, dt);
      const s = g.nav.slide(this.pos.x, this.pos.z, dx * k, dz * k, 0.12);
      this.pos.x = s.x;
      this.pos.z = s.z;
    }
    // Launched well off its feet: stop pretending to stand.
    if (this.body === 'up' && (d > 0.75 + this.limp * 0.3 || Math.abs(t.y - e.y) > 0.6)) this.knockDown(1.1);
  }

  /** Fallen shelves count as floor when finding a way, so when one is propped across the only gap: over the top. */
  private scramble() {
    let to: Pt = this.pos;
    let left = 1.5;
    for (const n of this.path) {
      const d = Math.hypot(n.x - to.x, n.z - to.z);
      const k = Math.min(1, left / (d || 1));
      to = { x: to.x + (n.x - to.x) * k, z: to.z + (n.z - to.z) * k };
      if ((left -= d) <= 0) break;
    }
    this.jam = 0;
    this.jump({ x: to.x, z: to.z });
  }

  private travel(dt: number) {
    if (this.hop) {
      const h = this.hop;
      h.t += dt / 0.8;
      const k = smooth(0.12, 1, h.t);
      this.pos.set(h.from.x + (h.to.x - h.from.x) * k, Math.sin(clamp(h.t, 0, 1) * Math.PI) * 1.05, h.from.z + (h.to.z - h.from.z) * k);
      this.yaw += wrapPi(Math.atan2(h.to.x - h.from.x, h.to.z - h.from.z) - this.yaw) * damp(12, dt);
      if (h.t >= 1) {
        this.pos.set(h.to.x, 0, h.to.z);
        this.hop = null;
        g.sfx.clack(this.pos, 7, true);
      }
      return;
    }
    this.pos.y = 0;
    let want = 0;
    if (this.goal && !this.frozen && this.body === 'up' && !STRIKE[this.act]) {
      this.repath -= dt;
      if (this.repath <= 0) {
        this.repath = rand(0.5, 0.8);
        this.path = g.nav.path(this.pos, this.goal) ?? [];
      }
      while (this.path.length > 1 && this.near(this.path[0], 0.22)) this.path.shift();
      const n = this.path[0];
      if (n) {
        const dx = n.x - this.pos.x;
        const dz = n.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        const last = this.path.length === 1;
        if (d > (last ? 0.06 : 0.02)) {
          want = this.speed * this.walkMul * (last ? clamp(d / 0.35, 0.25, 1) : 1);
          const step = Math.min(d, this.speedNow * dt);
          const s = g.nav.slide(this.pos.x, this.pos.z, (dx / d) * step, (dz / d) * step, 0.1);
          this.walked += Math.hypot(s.x - this.pos.x, s.z - this.pos.z) / this.rig.dims.s / (this.rig.dims.th / 0.4 / this.rig.dims.s);
          this.pos.x = s.x;
          this.pos.z = s.z;
          if (!this.strafe) this.yaw += wrapPi(Math.atan2(dx, dz) - this.yaw) * damp(8, dt);
        }
      }
    }
    if (this.act === 'lunge' && this.body === 'up' && this.face && this.actK > 0.4 && this.actK < 0.6) {
      // The leap itself. Stops short of landing on top of them.
      const dx = this.face.x - this.pos.x;
      const dz = this.face.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.62) {
        const step = Math.min(d - 0.62, dt * 4.6);
        const s = g.nav.slide(this.pos.x, this.pos.z, (dx / d) * step, (dz / d) * step, 0.1);
        this.pos.x = s.x;
        this.pos.z = s.z;
      }
    }
    if (this.limp > 0 && this.body === 'up' && !this.frozen && !STRIKE[this.act]) {
      // Staggers sideways, catches itself, staggers back.
      const w = Math.sin(g.time * 1.3 + this.seed * 3) + 0.6 * Math.sin(g.time * 2.9 + this.seed);
      const step = w * 0.32 * this.limp * dt;
      const s = g.nav.slide(this.pos.x, this.pos.z, Math.cos(this.yaw) * step, -Math.sin(this.yaw) * step, 0.12);
      this.pos.x = s.x;
      this.pos.z = s.z;
    }
    if (want < 0.3 || !this.near(this.mark, 0.45)) {
      this.mark = { x: this.pos.x, z: this.pos.z };
      this.jam = 0;
    } else if ((this.jam += dt) > 2.2 && g.store.fallenNear(this.pos)) return this.scramble();
    this.speedNow += (want - this.speedNow) * damp(7, dt);
    // Personal space.
    for (const c of g.cast.active) {
      if (c === this || c.body !== 'up' || c.hop) continue;
      const dx = this.pos.x - c.pos.x;
      const dz = this.pos.z - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5 && d > 0.001) {
        const k = ((0.5 - d) / d) * damp(5, dt) * 0.5;
        const s = g.nav.slide(this.pos.x, this.pos.z, dx * k, dz * k, 0.12);
        this.pos.x = s.x;
        this.pos.z = s.z;
      }
    }
  }

  private faceUpdate(dt: number) {
    this.blinkT -= dt;
    // Things pretending to be people forget to blink.
    if (this.blinkT < -0.13) this.blinkT = this.eyes ? rand(9, 16) : rand(1.5, 5);
    let e: Expr = this.expr;
    if (this.out) e = 'ko';
    // Airborne, or being carried about by the shirt.
    else if (this.body === 'down' && this.hurtT <= 0 && (this.flying || this.held > 0)) e = 'shock';
    else if (this.hurtT > 0 || this.body === 'down') e = 'hurt';
    else if (this.act === 'twitch' && this.eyes) e = 'wrong';
    else if (this.talking && !this.tells.mute && Math.sin(g.time * 26) > 0) e = this.mood === 'angry' ? 'angry' : 'talk';
    else if (this.mood === 'angry' || this.stance === 'fight') e = 'angry';
    // Bruises come up as they take a beating, and stay.
    const left = this.hp / this.maxHp;
    this.battered = Math.max(this.battered, left > 0.8 ? 0 : left > 0.55 ? 1 : left > 0.28 ? 2 : 3);
    this.rig.skin.face(e, this.blinkT < 0, this.battered);
  }

  /** Attach an item to a hand (right by default). */
  give(it: Item, left = false) {
    const part = left ? P.LAL : P.LAR;
    const d = this.rig.dims;
    const off = new THREE.Matrix4().makeTranslation(0, -d.la / 2 - 0.05, 0.05);
    const hold = (m: THREE.Matrix4) => m.multiplyMatrices(this.rig.bones[part].matrixWorld, off);
    g.items.carry(it, hold);
    this.carrying.set(it, hold);
  }
  /** How bad the face looks, 0 to 3. */
  battered = 0;
  private carrying = new Map<Item, Item['carrier']>();
  /** Drop whatever is still in either hand. */
  private emptyHands() {
    for (const [it, hold] of this.carrying) if (!it.gone && it.carrier === hold) g.items.release(it, it.pos.clone());
    this.carrying.clear();
  }

  dispose() {
    if (!this.alive) return;
    this.alive = false;
    g.ui.hush(this);
    // The shopping bag goes home with them; stock stays in the store.
    for (const it of this.carrying.keys()) if (it.def.id === 'bag' && it.carrier && !it.gone) g.items.remove(it);
    this.emptyHands();
    this.rig.dispose();
  }
  /** Pop out of existence in a cloud. */
  poof(color: number, goo = false) {
    const t = this.rig.pos[0];
    g.fx.emit('smoke', t, 16, color, 1.8);
    if (goo) {
      g.fx.emit('goo', t, 34, this.goo, 3.4);
      g.fx.splat({ x: t.x, y: 0, z: t.z }, { x: 0, y: 1, z: 0 }, this.goo, 0.42);
      g.sfx.splat(t);
    }
    this.dispose();
  }
}
