import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { V3 } from './util';

export { RAPIER };

/** Collision layers. Characters take one bit each (6-15) so a ragdoll never fights its own limbs. */
export const L = { STATIC: 1, PROP: 2, FURN: 4, HAND: 8, DEBRIS: 16, HELD: 32, CHARS: 0xffc0 } as const;
export const MAX_CHARS = 10;
export const charBit = (slot: number) => 1 << (6 + slot);
const grp = (member: number, filter: number) => ((member << 16) | filter) >>> 0;

export const GROUPS = {
  static: grp(L.STATIC, 0xffff),
  prop: grp(L.PROP, L.STATIC | L.PROP | L.FURN | L.HAND | L.HELD | L.CHARS),
  furn: grp(L.FURN, 0xffff),
  hand: grp(L.HAND, L.STATIC | L.PROP | L.FURN | L.DEBRIS | L.CHARS),
  /** Just let something go: pass through it, and still hit people. */
  handSoft: grp(L.HAND, L.STATIC | L.FURN | L.CHARS),
  held: grp(L.HELD, L.STATIC | L.PROP | L.FURN | L.DEBRIS | L.CHARS),
  debris: grp(L.DEBRIS, L.STATIC | L.FURN | L.HAND | L.HELD),
  char: (slot: number) => grp(charBit(slot), 0xffff & ~charBit(slot)),
  /** Ghosts mid-phase: they only touch the floor and walls. */
  phased: (slot: number) => grp(charBit(slot), L.STATIC),
  none: 0,
  rayAll: grp(0xffff, 0xffff),
  rayStatic: grp(0xffff, L.STATIC | L.FURN),
  rayGrab: grp(0xffff, L.PROP | L.FURN | L.CHARS),
};

export type EntType = 'static' | 'panel' | 'furn' | 'item' | 'char' | 'hand' | 'debris';

/** Links a rigid body to the game object that owns it. `pv`/`pw` hold the velocity going into the step. */
export interface Ent {
  type: EntType;
  body: RAPIER.RigidBody;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ref: any;
  part: number;
  pv: THREE.Vector3;
  pw: THREE.Vector3;
}

export interface ColliderOpts {
  density?: number;
  mass?: number;
  friction?: number;
  bounce?: number;
  groups: number;
  events?: boolean;
  at?: V3;
  rot?: RAPIER.Rotation;
}

export class Physics {
  world: RAPIER.World;
  private queue = new RAPIER.EventQueue(true);
  private ents = new Map<number, Ent>();
  private moving = new Set<Ent>();
  private pairs: [Ent, Ent][] = [];
  onContact: (a: Ent, b: Ent) => void = () => {};

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.numSolverIterations = 4;
  }

  static init = () => RAPIER.init();

  body(kind: 'fixed' | 'dynamic' | 'kinematic', p: V3, r?: RAPIER.Rotation, tune?: (d: RAPIER.RigidBodyDesc) => void) {
    const d =
      kind === 'fixed' ? RAPIER.RigidBodyDesc.fixed() : kind === 'dynamic' ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased();
    d.setTranslation(p.x, p.y, p.z);
    if (r) d.setRotation(r);
    tune?.(d);
    return this.world.createRigidBody(d);
  }

  ent(type: EntType, body: RAPIER.RigidBody, ref: unknown, part = 0): Ent {
    const e: Ent = { type, body, ref, part, pv: new THREE.Vector3(), pw: new THREE.Vector3() };
    if (!body.isFixed()) this.moving.add(e);
    return e;
  }

  collider(shape: RAPIER.ColliderDesc, e: Ent, o: ColliderOpts) {
    if (o.mass !== undefined) shape.setMass(o.mass);
    else shape.setDensity(o.density ?? 300);
    shape.setFriction(o.friction ?? 0.7).setRestitution(o.bounce ?? 0.05).setCollisionGroups(o.groups);
    if (o.at) shape.setTranslation(o.at.x, o.at.y, o.at.z);
    if (o.rot) shape.setRotation(o.rot);
    if (o.events) shape.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const c = this.world.createCollider(shape, e.body);
    this.ents.set(c.handle, e);
    return c;
  }

  /** A fixed box with no owner, for floors, walls and counters. */
  staticBox(x: number, y: number, z: number, w: number, h: number, d: number, friction = 0.8) {
    const b = this.body('fixed', { x, y, z });
    const e = this.ent('static', b, null);
    this.collider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), e, { groups: GROUPS.static, friction });
    return b;
  }

  owner(c: RAPIER.Collider): Ent | undefined {
    return this.ents.get(c.handle);
  }

  remove(e: Ent) {
    if (!e.body.isValid()) return;
    for (let i = 0; i < e.body.numColliders(); i++) this.ents.delete(e.body.collider(i).handle);
    this.moving.delete(e);
    this.world.removeRigidBody(e.body);
  }

  removeCollider(c: RAPIER.Collider) {
    this.ents.delete(c.handle);
    this.world.removeCollider(c, true);
  }

  /** Tell the tracker a body switched between fixed and dynamic. */
  retype(e: Ent) {
    if (e.body.isFixed()) this.moving.delete(e);
    else this.moving.add(e);
  }

  step(dt: number) {
    for (const e of this.moving) {
      if (e.body.isSleeping()) continue;
      e.body.linvel(e.pv);
      e.body.angvel(e.pw);
    }
    this.world.timestep = dt;
    this.world.step(this.queue);
    this.pairs.length = 0;
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.ents.get(h1);
      const b = this.ents.get(h2);
      if (a && b && a !== b) this.pairs.push([a, b]);
    });
    for (const [a, b] of this.pairs) {
      // An earlier contact this frame may have destroyed one of them.
      if (a.body.isValid() && b.body.isValid()) this.onContact(a, b);
    }
  }

  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  /** Returns the hit distance and entity, or null. */
  cast(o: V3, d: V3, max: number, groups: number, skip?: RAPIER.RigidBody) {
    this.ray.origin = { x: o.x, y: o.y, z: o.z };
    this.ray.dir = { x: d.x, y: d.y, z: d.z };
    const hit = this.world.castRay(this.ray, max, true, undefined, groups, undefined, skip);
    if (!hit) return null;
    return { t: hit.timeOfImpact, ent: this.ents.get(hit.collider.handle) };
  }

  private ball = new RAPIER.Ball(0.1);
  private idQ = { x: 0, y: 0, z: 0, w: 1 };
  /** Every entity touching a sphere. */
  overlap(p: V3, r: number, groups: number, cb: (e: Ent, c: RAPIER.Collider) => void) {
    // Collect first: the callback may add or remove bodies, which the engine forbids mid-query.
    const found: RAPIER.Collider[] = [];
    this.ball.radius = r;
    this.world.intersectionsWithShape(p, this.idQ, this.ball, (c) => found.push(c) > 0, undefined, groups);
    for (const c of found) {
      const e = this.ents.get(c.handle);
      if (e && e.body.isValid()) cb(e, c);
    }
  }
}

const _d = new THREE.Vector3();
/** Velocity going into the step at a world point, so the tip of a swung bat counts for more than its handle. */
export function velocityAt(e: Ent, p: V3, out: THREE.Vector3): THREE.Vector3 {
  const t = e.body.translation();
  _d.set(p.x - t.x, p.y - t.y, p.z - t.z);
  return out.copy(e.pw).cross(_d).add(e.pv);
}
