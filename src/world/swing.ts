import * as THREE from 'three';
import { g } from '../core/ctx';
import { matProp } from '../core/textures';
import { clamp, damp, type V3 } from '../core/util';
import type { Pullable } from './lift';

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();

/** A door on a hinge: pull it by the handle, shove it with a palm, or click it on desktop. Opens toward the player. */
export class Swing implements Pullable {
  readonly root = new THREE.Group();
  /** How far open it is, and how fast it is going, in radians. */
  angle = 0;
  private spin = 0;
  /** Set while it is swinging somewhere by itself. */
  private goal: number | null = null;
  private stop: ReturnType<typeof g.physics.staticBox>;
  private latched = true;
  held = false;

  constructor(
    readonly name: string,
    /** Where the hinge is. The door hangs from it along +X, or -X when `side` is -1, and opens toward -Z. */
    readonly at: THREE.Vector3,
    readonly w: number,
    readonly h: number,
    readonly side: 1 | -1,
    readonly max: number,
    geo: THREE.BufferGeometry,
    /** Handle, measured from the hinge. */
    private readonly grip: THREE.Vector3,
  ) {
    this.root.position.copy(at);
    this.root.add(new THREE.Mesh(geo, matProp));
    g.scene.add(this.root);
    // Shut means shut: nothing goes in or comes out through it.
    this.stop = g.physics.staticBox(at.x + (side * w) / 2, at.y, at.z, w, h, 0.02);
  }

  get verb() {
    return this.open ? 'close' : 'open';
  }
  /** Moves the whole thing up or down, with whatever it is the front of. */
  lift(y: number) {
    if (this.at.y === y) return;
    this.root.position.y = this.at.y = y;
    const t = this.stop.translation();
    this.stop.setTranslation({ x: t.x, y, z: t.z }, true);
  }
  get open() {
    return this.angle > 0.3;
  }
  handle(out: THREE.Vector3) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const { x, y, z } = this.grip;
    // The grip's own depth stands out from the face, whichever way that is facing.
    return out.set(this.at.x + x * c + z * s * this.side, this.at.y + y, this.at.z - Math.abs(x) * s + z * c);
  }
  /** How far round the hinge a point is, matching `angle`. */
  private bearing(p: V3) {
    return Math.atan2(this.at.z - p.z, (p.x - this.at.x) * this.side);
  }

  toggle() {
    this.swing(!this.open);
  }
  swing(open: boolean) {
    this.goal = open ? this.max : 0;
    if (open && this.latched) this.unlatch();
  }
  /** Blown open from inside. */
  fling() {
    this.goal = null;
    this.unlatch();
    this.spin = 14;
  }
  private unlatch() {
    if (!this.latched) return;
    this.latched = false;
    for (let i = 0; i < this.stop.numColliders(); i++) this.stop.collider(i).setEnabled(false);
    g.sfx.clack(this.handle(_p), 3);
  }

  /** A hand has hold of it. */
  pull(p: V3) {
    this.held = true;
    this.goal = null;
    const to = clamp(this.bearing(p) - Math.atan2(-this.grip.z, Math.abs(this.grip.x)), 0, this.max);
    if (to > 0.12) this.unlatch();
    this.spin = clamp((to - this.angle) / Math.max(g.dt, 1e-3), -12, 12);
    if (this.latched) this.spin = 0;
    else this.angle = to;
  }

  /** An open palm against either face moves it along. */
  push(p: V3, r = 0.055) {
    if (this.held || this.latched || Math.abs(p.y - this.at.y) > this.h / 2) return;
    const d = Math.hypot(p.x - this.at.x, p.z - this.at.z);
    if (d < 0.06 || d > this.w + 0.04) return;
    const gap = this.bearing(p) - this.angle;
    const room = r / d;
    if (Math.abs(gap) >= room) return;
    this.goal = null;
    const to = clamp(this.angle + gap - Math.sign(gap || 1) * room, 0, this.max);
    this.spin = clamp((to - this.angle) / Math.max(g.dt, 1e-3), -7, 7);
    this.angle = to;
  }

  /** Where a line of sight meets it, or null. */
  hit(o: THREE.Vector3, d: THREE.Vector3): number | null {
    // Into the door's own space: x along it, z out of its face.
    const spin = this.angle * this.side;
    const [c, s] = [Math.cos(-spin), Math.sin(-spin)];
    _p.copy(o).sub(this.at);
    _p.set(_p.x * c + _p.z * s, _p.y, -_p.x * s + _p.z * c);
    _d.set(d.x * c + d.z * s, d.y, -d.x * s + d.z * c);
    if (Math.abs(_d.z) < 1e-4) return null;
    const t = -_p.z / _d.z;
    if (t < 0) return null;
    const x = (_p.x + _d.x * t) * this.side;
    return x > -0.01 && x < this.w + 0.01 && Math.abs(_p.y + _d.y * t) < this.h / 2 ? t : null;
  }

  update(dt: number) {
    if (!this.held) {
      if (this.goal !== null) {
        const before = this.angle;
        this.angle += (this.goal - this.angle) * damp(this.goal ? 9 : 15, dt);
        this.spin = dt > 0 ? (this.angle - before) / dt : 0;
        if (Math.abs(this.goal - this.angle) < 0.02) this.goal = null;
      } else {
        this.angle += this.spin * dt;
        this.spin *= Math.exp(-3.2 * dt);
        if (this.angle > this.max) {
          this.angle = this.max;
          this.spin *= -0.25;
        }
        // Nearly shut is shut.
        if (this.angle < 0.14 && this.spin < 0.4) this.angle += (0 - this.angle) * damp(14, dt);
      }
      if (this.angle <= 0.03 && !this.latched && this.spin <= 0.1) {
        g.sfx.clack(this.handle(_p), 3 + Math.min(6, -this.spin), true);
        this.latched = true;
        this.spin = 0;
        this.angle = 0;
        this.goal = null;
        for (let i = 0; i < this.stop.numColliders(); i++) this.stop.collider(i).setEnabled(true);
      }
      this.angle = clamp(this.angle, 0, this.max);
    }
    this.held = false;
    this.root.rotation.y = this.angle * this.side;
  }

  reset() {
    this.angle = this.spin = 0;
    this.goal = null;
    this.latched = true;
    for (let i = 0; i < this.stop.numColliders(); i++) this.stop.collider(i).setEnabled(true);
  }
}
