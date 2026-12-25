import * as THREE from 'three';
import { g } from '../core/ctx';
import { at as place, ball, box, cyl, merge } from '../core/build';
import { GROUPS, RAPIER } from '../core/physics';
import { matProp } from '../core/textures';
import { clamp, damp, type V3 } from '../core/util';

const _v = new THREE.Vector3();

/** Anything the player pulls by a handle: doors, and the lever. */
export interface Pullable {
  readonly name: string;
  readonly verb: string;
  readonly open: boolean;
  held: boolean;
  handle(out: THREE.Vector3): THREE.Vector3;
  pull(p: V3): void;
  push(p: V3): void;
  toggle(): void;
  hit(o: THREE.Vector3, d: THREE.Vector3): number | null;
}

/** How far apart the two machines ride. */
export const RISE = 0.72;

/** Two machines, one gap in the worktop. They share a dumb waiter: one is out, the other is parked above or below. */
export class Lift {
  readonly root = new THREE.Group();
  /** 0 with the lower machine out, 1 with the upper one. */
  k = 0;
  private want: 0 | 1 = 0;
  private body = g.physics.body('kinematic', { x: 0, y: 0, z: 0 });
  private ent = g.physics.ent('static', this.body, null);

  constructor() {
    g.scene.add(this.root);
  }
  /** A solid part of whatever is riding, placed as if nothing had moved. */
  solid(x: number, y: number, z: number, w: number, h: number, d: number) {
    g.physics.collider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), this.ent, { groups: GROUPS.static, friction: 0.8, at: { x, y, z } });
  }
  get y() {
    // Eases off at both ends, or the cups go flying.
    const s = this.k * this.k * (3 - 2 * this.k);
    return -s * RISE;
  }
  get moving() {
    return this.k !== this.want;
  }
  get which() {
    return this.want;
  }
  /** Out and standing still. */
  ready(i: 0 | 1) {
    return this.k === i;
  }
  swap() {
    this.want = this.want ? 0 : 1;
  }
  update(dt: number) {
    if (!this.moving) return;
    this.k = clamp(this.k + Math.sign(this.want - this.k) * (dt / 0.9), 0, 1);
    this.place();
    this.body.setNextKinematicTranslation({ x: 0, y: this.y, z: 0 });
    if (!this.moving) g.sfx.clack({ x: 0.78, y: 1, z: 3.4 }, 9, true);
  }
  private place() {
    this.root.position.y = this.y;
  }
  reset() {
    this.k = this.want = 0;
    this.place();
    this.body.setTranslation({ x: 0, y: 0, z: 0 }, true);
  }
}

/** Pull it down and let go. It springs back up by itself. */
export class Lever implements Pullable {
  readonly name = 'lever';
  readonly verb = 'pull';
  readonly open = false;
  held = false;
  private tilt = 0;
  private going = false;
  private fired = false;
  private arm: THREE.Mesh;
  constructor(
    readonly at: THREE.Vector3,
    readonly len: number,
    private readonly act: () => void,
  ) {
    this.arm = new THREE.Mesh(merge(place(box(0.024, len, 0.024, 0x9aa7ab, 0.006), 0, len / 2), place(ball(0.042, 0xc3202b), 0, len), place(cyl(0.035, 0.035, 0.05, 0x59656b, 12), 0, 0, 0, 0, 0, Math.PI / 2)), matProp);
    this.arm.position.copy(at);
    g.scene.add(this.arm);
  }
  /** Straight up at rest; comes down toward the player. */
  handle(out: THREE.Vector3) {
    return out.set(this.at.x, this.at.y + Math.cos(this.tilt) * this.len, this.at.z - Math.sin(this.tilt) * this.len);
  }
  pull(p: V3) {
    this.held = true;
    this.going = false;
    this.lean(clamp(Math.atan2(this.at.z - p.z, p.y - this.at.y), 0, 1.5));
  }
  push() {}
  toggle() {
    if (this.tilt < 0.2) this.going = true;
  }
  private lean(a: number) {
    this.tilt = a;
    if (a > 1 && !this.fired) {
      this.fired = true;
      g.sfx.metal(this.at, 0.6);
      this.act();
    }
  }
  hit(o: THREE.Vector3, d: THREE.Vector3): number | null {
    _v.set(this.at.x, this.at.y + this.len * 0.6, this.at.z).sub(o);
    const t = _v.dot(d);
    return t > 0 && _v.addScaledVector(d, -t).length() < 0.13 ? t : null;
  }
  update(dt: number) {
    if (!this.held) {
      if (this.going) {
        this.lean(Math.min(1.3, this.tilt + dt * 7));
        if (this.tilt >= 1.3) this.going = false;
      } else this.tilt += (0 - this.tilt) * damp(9, dt);
      if (this.tilt < 0.25 && !this.going) this.fired = false;
    }
    this.held = false;
    this.arm.rotation.x = -this.tilt;
  }
  reset() {
    this.tilt = 0;
    this.going = this.fired = false;
  }
}

