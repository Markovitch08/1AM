import * as THREE from 'three';
import { g } from '../core/ctx';
import { GROUPS, RAPIER, type Ent } from '../core/physics';
import { clamp, damp, rand } from '../core/util';
import { buildBody, P, PARTS, type Dims, type Expr, type Look } from './look';
import { drawClothes, drawFace, SHEET } from './paint';
import type { Pose } from './pose';
import { lit } from '../world/light';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

/** Parent part, joint position relative to each part's centre. Filled per body size. */
interface Joint {
  a: number;
  b: number;
  pa: THREE.Vector3;
  pb: THREE.Vector3;
  hinge: [number, number] | null;
}
const MASS = [5.5, 1.3, 0.7, 0.6, 0.7, 0.6, 1.5, 1.2, 1.5, 1.2];

let charMat: THREE.MeshLambertMaterial;

/**
 * An active ragdoll. Ten real rigid bodies, jointed; while `muscle` is up each one is steered toward the
 * animated pose, and when it drops the body simply falls over.
 */
export class Rig {
  bodies: RAPIER.RigidBody[] = [];
  ents: Ent[] = [];
  bones: THREE.Bone[] = [];
  /** World position of each part after the last step. */
  pos: THREE.Vector3[] = [];
  muscle = new Float32Array(PARTS).fill(1);
  dims: Dims;
  mesh: THREE.SkinnedMesh;
  live = true;
  private joints: Joint[] = [];
  private cols: RAPIER.Collider[] = [];
  private tex: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private face = '';
  private tp: THREE.Vector3[] = [];
  private tq: THREE.Quaternion[] = [];
  private eyes: THREE.Mesh | null = null;
  mat: THREE.MeshLambertMaterial;
  /** Where the animation wants the torso this frame. */
  get target0() {
    return this.tp[0];
  }

  constructor(readonly owner: object, readonly slot: number, readonly look: Look, at: THREE.Vector3, yaw: number, eyes: boolean) {
    const { geo, dims, centres } = buildBody(look);
    this.dims = dims;
    const cv = document.createElement('canvas');
    cv.width = SHEET.w;
    cv.height = SHEET.h;
    this.ctx = cv.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    charMat ??= new THREE.MeshLambertMaterial({ vertexColors: true });
    this.mat = lit(charMat.clone());
    this.mat.map = this.tex;
    this.mat.side = look.ghost || look.coat !== undefined ? THREE.DoubleSide : THREE.FrontSide;
    if (look.ghost) {
      this.mat.transparent = true;
      this.mat.opacity = 0.85;
      this.mat.emissive.setHex(0x1d5f74);
    }
    this.mesh = new THREE.SkinnedMesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !look.ghost;
    this.mesh.layers.enable(3);
    const inv: THREE.Matrix4[] = [];
    for (let i = 0; i < PARTS; i++) {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      this.bones.push(b);
      inv.push(new THREE.Matrix4().makeTranslation(centres[i].x, centres[i].y, centres[i].z).invert());
      this.pos.push(new THREE.Vector3());
      this.tp.push(new THREE.Vector3());
      this.tq.push(new THREE.Quaternion());
    }
    this.mesh.bindMode = THREE.DetachedBindMode;
    this.mesh.bind(new THREE.Skeleton(this.bones, inv), new THREE.Matrix4());
    g.scene.add(this.mesh);

    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const s = dims.s;
    const heft = s ** 1.6 * (0.6 + dims.girth * 0.4);
    const cap = (h: number, r: number) => RAPIER.ColliderDesc.capsule(Math.max(0.01, h / 2 - r), r);
    const gk = Math.sqrt(dims.girth);
    const shapes = [
      RAPIER.ColliderDesc.cuboid(0.145 * s * dims.girth, dims.torso / 2, 0.1 * s * dims.girth),
      RAPIER.ColliderDesc.ball(dims.head * 0.96),
      cap(dims.ua, 0.05 * s * gk),
      cap(dims.la, 0.046 * s * gk),
      cap(dims.ua, 0.05 * s * gk),
      cap(dims.la, 0.046 * s * gk),
      cap(dims.th, 0.068 * s * gk),
      cap(dims.sh, 0.056 * s * gk),
      cap(dims.th, 0.068 * s * gk),
      cap(dims.sh, 0.056 * s * gk),
    ];
    for (let i = 0; i < PARTS; i++) {
      _v.copy(centres[i]).applyQuaternion(rot).add(at);
      const body = g.physics.body('dynamic', _v, rot, (d) => d.setLinearDamping(0.15).setAngularDamping(1.6));
      const e = g.physics.ent('char', body, owner, i);
      this.cols.push(g.physics.collider(shapes[i], e, { groups: GROUPS.char(slot), mass: MASS[i] * heft, friction: i >= 6 ? 0.3 : 0.6, events: true }));
      this.bodies.push(body);
      this.ents.push(e);
    }
    const neck = dims.hip + dims.torso;
    const shY = neck - 0.06 * s;
    const jt = (a: number, b: number, x: number, y: number, hinge: [number, number] | null = null) => {
      const p = new THREE.Vector3(x, y, 0);
      const pa = p.clone().sub(centres[a]);
      const pb = p.clone().sub(centres[b]);
      this.joints.push({ a, b, pa, pb, hinge });
      const data = hinge ? RAPIER.JointData.revolute(pa, pb, { x: 1, y: 0, z: 0 }) : RAPIER.JointData.spherical(pa, pb);
      if (hinge) {
        data.limitsEnabled = true;
        data.limits = hinge;
      }
      g.physics.world.createImpulseJoint(data, this.bodies[a], this.bodies[b], true);
    };
    jt(P.TORSO, P.HEAD, 0, neck);
    jt(P.TORSO, P.UAL, dims.shoulder, shY);
    jt(P.UAL, P.LAL, dims.shoulder, shY - dims.ua, [-2.4, 0.05]);
    jt(P.TORSO, P.UAR, -dims.shoulder, shY);
    jt(P.UAR, P.LAR, -dims.shoulder, shY - dims.ua, [-2.4, 0.05]);
    jt(P.TORSO, P.THL, dims.hipX, dims.hip);
    jt(P.THL, P.SHL, dims.hipX, dims.hip - dims.th, [-0.05, 2.2]);
    jt(P.TORSO, P.THR, -dims.hipX, dims.hip);
    jt(P.THR, P.SHR, -dims.hipX, dims.hip - dims.th, [-0.05, 2.2]);

    if (eyes) {
      // Layer 3 only: visible to the security camera and nobody else.
      const eg = new THREE.SphereGeometry(0.032 * s, 8, 6);
      const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, depthTest: false });
      this.eyes = new THREE.Mesh(eg, m);
      const e2 = new THREE.Mesh(eg, m);
      e2.position.x = -0.1 * s;
      this.eyes.add(e2);
      this.eyes.layers.set(3);
      e2.layers.set(3);
      this.eyes.renderOrder = 40;
      this.eyes.matrixAutoUpdate = false;
      g.scene.add(this.eyes);
    }
    drawClothes(this.ctx, look);
    this.setFace('calm', false);
    this.sync();
  }

  /** `hurt` runs from 0, untouched, to 3, somebody should call somebody. */
  setFace(e: Expr, blink: boolean, hurt = 0) {
    const k = `${e}${blink}${hurt}`;
    if (k === this.face) return;
    this.face = k;
    drawFace(this.ctx, this.look, e, blink, hurt);
    this.tex.needsUpdate = true;
  }

  setGroups(phased: boolean) {
    for (const c of this.cols) c.setCollisionGroups(phased ? GROUPS.phased(this.slot) : GROUPS.char(this.slot));
  }

  /** Forward kinematics: joint angles to a world transform for every part. */
  solve(p: Pose, root: THREE.Vector3, yaw: number) {
    const d = this.dims;
    const T = this.tq;
    _q.setFromAxisAngle(_v.set(0, 1, 0), yaw);
    // Torso pivots at the hips.
    T[0].copy(_q).multiply(_q2.setFromEuler(_e.set(p.lean, p.twist, p.roll)));
    _w.set(0, d.hip + p.lift, p.shift).applyQuaternion(_q).add(root);
    this.tp[0].set(0, d.torso / 2, 0).applyQuaternion(T[0]).add(_w);
    T[1].copy(T[0]).multiply(_q2.setFromEuler(_e.set(p.nod, p.look, p.tilt, 'YXZ')));
    const arm = (u: number, l: number, sx: number, a: readonly [number, number, number]) => {
      T[u].copy(T[0]).multiply(_q2.setFromEuler(_e.set(-a[0], 0, sx * a[1], 'ZXY')));
      T[l].copy(T[u]).multiply(_q2.setFromAxisAngle(_v.set(1, 0, 0), -a[2]));
    };
    arm(P.UAL, P.LAL, 1, p.armL);
    arm(P.UAR, P.LAR, -1, p.armR);
    const leg = (u: number, l: number, a: readonly [number, number]) => {
      // Legs hang from the hips but ignore torso lean.
      T[u].copy(_q).multiply(_q2.setFromAxisAngle(_v.set(1, 0, 0), -a[0]));
      T[l].copy(T[u]).multiply(_q2.setFromAxisAngle(_v.set(1, 0, 0), a[1]));
    };
    leg(P.THL, P.SHL, p.legL);
    leg(P.THR, P.SHR, p.legR);
    for (const j of this.joints) this.tp[j.b].copy(j.pa).applyQuaternion(T[j.a]).add(this.tp[j.a]).sub(_v.copy(j.pb).applyQuaternion(T[j.b]));
  }

  /** Steer every part toward the solved pose. Call once per frame before the physics step. */
  drive(dt: number, gain: number) {
    for (let i = 0; i < PARTS; i++) {
      const m = this.muscle[i] * gain;
      if (m <= 0.01) continue;
      const b = this.bodies[i];
      const arm = i >= 2 && i <= 5;
      const k = damp(arm ? 34 : 22, dt) / dt;
      const mix = Math.min(1, m * m);
      const t = b.translation();
      const cv = b.linvel();
      _v.set(this.tp[i].x - t.x, this.tp[i].y - t.y, this.tp[i].z - t.z).multiplyScalar(k);
      if (_v.length() > 9) _v.setLength(9);
      b.setLinvel({ x: cv.x + (_v.x - cv.x) * mix, y: cv.y + (_v.y - cv.y) * mix, z: cv.z + (_v.z - cv.z) * mix }, true);
      const r = b.rotation();
      _q.set(-r.x, -r.y, -r.z, r.w).premultiply(this.tq[i]);
      if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      const a = 2 * Math.acos(clamp(_q.w, -1, 1));
      const s = Math.sqrt(Math.max(1e-9, 1 - _q.w * _q.w));
      _v.set(_q.x, _q.y, _q.z).multiplyScalar((a / s) * k);
      if (_v.length() > 24) _v.setLength(24);
      const cw = b.angvel();
      b.setAngvel({ x: cw.x + (_v.x - cw.x) * mix, y: cw.y + (_v.y - cw.y) * mix, z: cw.z + (_v.z - cw.z) * mix }, true);
    }
  }

  /** Keeps a limp body from folding into shapes that hurt to look at. */
  limits(dt: number) {
    if (this.bodies[0].isSleeping()) return;
    for (const j of this.joints) {
      if (j.hinge) continue;
      const max = j.b === P.HEAD ? 0.9 : j.b === P.THL || j.b === P.THR ? 1.7 : 2.5;
      const ra = this.bodies[j.a].rotation();
      const rb = this.bodies[j.b].rotation();
      _q.set(rb.x, rb.y, rb.z, rb.w);
      _q2.set(-ra.x, -ra.y, -ra.z, ra.w).premultiply(_q);
      if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
      const a = 2 * Math.acos(clamp(_q2.w, -1, 1));
      if (a < max) continue;
      const s = Math.sqrt(Math.max(1e-9, 1 - _q2.w * _q2.w));
      const k = Math.min(9, (a - max) * 14) * damp(30, dt);
      const w = this.bodies[j.b].angvel();
      this.bodies[j.b].setAngvel({ x: w.x - (_q2.x / s) * k, y: w.y - (_q2.y / s) * k, z: w.z - (_q2.z / s) * k }, true);
    }
  }

  push(v: THREE.Vector3, w = 0) {
    for (const b of this.bodies) {
      const c = b.linvel();
      b.setLinvel({ x: c.x + v.x, y: c.y + v.y, z: c.z + v.z }, true);
      if (w) b.setAngvel({ x: rand(-w, w), y: rand(-w, w), z: rand(-w, w) }, true);
    }
  }
  setVel(v: THREE.Vector3) {
    for (const b of this.bodies) b.setLinvel(v, true);
  }
  /** Undo the energy a breakable wall just absorbed so the body carries on through the hole. */
  carryThrough(k: number) {
    for (const e of this.ents) e.body.setLinvel({ x: e.pv.x * k, y: e.pv.y * k + 0.5, z: e.pv.z * k }, true);
  }

  /** Copy the simulation onto the skeleton. */
  sync() {
    for (let i = 0; i < PARTS; i++) {
      const b = this.bodies[i];
      _v.copy(b.translation() as THREE.Vector3);
      _q.copy(b.rotation() as THREE.Quaternion);
      this.pos[i].copy(_v);
      this.bones[i].matrixWorld.compose(_v, _q, ONE);
    }
    if (this.eyes) {
      const d = this.dims;
      _m.makeTranslation(0.05 * d.s, 0.02 * d.s, d.head);
      this.eyes.matrixWorld.multiplyMatrices(this.bones[1].matrixWorld, _m);
      this.eyes.matrix.copy(this.eyes.matrixWorld);
    }
  }

  dispose() {
    if (!this.live) return;
    this.live = false;
    g.items.dropBlobsOn(new Set(this.bones.map((b) => b.matrixWorld)));
    for (const e of this.ents) g.physics.remove(e);
    g.scene.remove(this.mesh);
    if (this.eyes) {
      g.scene.remove(this.eyes);
      this.eyes.geometry.dispose();
      (this.eyes.material as THREE.Material).dispose();
    }
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
