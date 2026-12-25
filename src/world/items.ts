import * as THREE from 'three';
import { g } from '../core/ctx';
import { GROUPS, RAPIER, type Ent } from '../core/physics';
import { matProp } from '../core/textures';
import { lit } from './light';
import { clamp, inBox, pick, rand, type Box3, type V3 } from '../core/util';
import type { FoodPart } from '../game/orders';
import { DEFS, halfH, PRODUCTS, reach, type ItemDef } from './itemdefs';
import { COOLER, CUPBOARD, GONDOLAS, ROOM, SPOT, TOP } from './layout';

const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
/** The bottom bun lies dome-down and squashed once something is stacked on it. */
const FLIPPED = new THREE.Matrix4().makeRotationX(Math.PI).scale(new THREE.Vector3(1, 0.7, 1));

export type Fill = 'coffee' | 'cola' | 'slush';
export const FILL_COLOR: Record<Fill, number> = { coffee: 0x3a1d0c, cola: 0x5a1a10, slush: 0x36c6f0 };
const COOK_COLORS: Record<string, [number, number, number]> = {
  patty: [0xd8705f, 0x6e3c1f, 0x17110e],
  sausage: [0xe79a86, 0xa8431f, 0x1a120e],
  bun: [0xdd9c50, 0xb8702a, 0x1c140e],
  hbun: [0xe0a45a, 0xb8702a, 0x1c140e],
  potato: [0xc39c66, 0xa36a30, 0x1c140e],
};

export class Item {
  ent: Ent | null = null;
  readonly m = new THREE.Matrix4();
  readonly pos = new THREE.Vector3();
  /** Item this one is stacked on, or a carrier that supplies its transform. */
  parent: Item | null = null;
  carrier: ((out: THREE.Matrix4) => void) | null = null;
  readonly offset = new THREE.Matrix4();
  stack: Item[] = [];
  stackH = 0;
  held: object | null = null;
  pinned = false;
  cook = 0;
  fried = false;
  heat = 0;
  sauces = new Set<string>();
  fill: Fill | null = null;
  level = 0;
  value = 0;
  scannedAt = -9;
  /** Set while a customer is waiting for this product to be rung up. */
  brought = false;
  /** Thrown at the player by this character; clears once it lands or is blocked. */
  hostile: object | null = null;
  /** Last sent flying by somebody other than the player, bounces included. */
  notTheirFault = false;
  /** When somebody last bumped into it while it was lying about. What it does next is their own fault. */
  nudgedAt = -9;
  born = g.time;
  gone = false;
  dirty = true;
  constructor(readonly def: ItemDef, readonly slot: number) {}

  get label() {
    const n = this.def.name;
    return this.fried && this.def.id !== 'fries' ? `Deep-Fried ${n}` : n;
  }
  root(): Item {
    return this.parent ?? this;
  }
  wake() {
    const r = this.root();
    if (!r.ent) return;
    if (r.pinned) {
      r.pinned = false;
      r.ent.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      g.physics.retype(r.ent);
    }
    r.ent.body.wakeUp();
  }
}

interface Blob {
  item: Item | null;
  bone: THREE.Matrix4 | null;
  local: THREE.Matrix4;
  on: boolean;
}
const BLOBS = 130;
/** Where each weapon for sale hangs once it is bought. */
const PEGS: Record<string, [number, number]> = { bat: [-0.8, 1.88], sledge: [-0.8, 2.04], katana: [-0.8, 2.2], crowbar: [0.02, 1.88], club: [0.02, 2.2] };

/** Out of the fryer and onto the clear bit of counter beside it, not onto the floor. */
const hop = (p: V3): V3 => ({ x: (-0.185 - p.x) / 0.6 + rand(-0.05, 0.05), y: 2.6, z: (3.36 - p.z) / 0.6 });

export class Items {
  all: Item[] = [];
  private meshes = new Map<string, THREE.InstancedMesh>();
  private slots = new Map<string, (Item | null)[]>();
  private liquid: THREE.InstancedMesh;
  private blobMesh: THREE.InstancedMesh;
  private blobs: Blob[] = [];
  private bi = 0;

  constructor() {
    for (const d of Object.values(DEFS)) {
      const mesh = new THREE.InstancedMesh(d.geo(), matProp, d.max);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < d.max; i++) {
        mesh.setMatrixAt(i, HIDE);
        mesh.setColorAt(i, _c.setHex(0xffffff));
      }
      mesh.visible = false;
      g.scene.add(mesh);
      this.meshes.set(d.id, mesh);
      this.slots.set(d.id, new Array(d.max).fill(null));
    }
    this.liquid = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0385, 0.0375, 0.004, 12), lit(new THREE.MeshLambertMaterial()), DEFS.cup.max);
    this.blobMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), lit(new THREE.MeshLambertMaterial()), BLOBS);
    for (const x of [this.liquid, this.blobMesh]) {
      x.frustumCulled = false;
      for (let i = 0; i < x.count; i++) {
        x.setMatrixAt(i, HIDE);
        x.setColorAt(i, _c.setHex(0xffffff));
      }
      g.scene.add(x);
    }
    for (let i = 0; i < BLOBS; i++) this.blobs.push({ item: null, bone: null, local: new THREE.Matrix4(), on: false });
  }

  spawn(id: string, at: V3, o: { rot?: THREE.Quaternion; asleep?: boolean; pinned?: boolean; vel?: V3 } = {}): Item {
    const def = DEFS[id];
    const slots = this.slots.get(id)!;
    let i = slots.indexOf(null);
    if (i < 0) {
      // Pool is full: recycle the oldest one nobody is using.
      const old = slots.filter((x) => x && !x.held && !x.parent && !x.carrier && !x.brought).sort((a, b) => a!.born - b!.born)[0] ?? slots[0]!;
      this.remove(old);
      i = slots.indexOf(null);
    }
    const it = new Item(def, i);
    slots[i] = it;
    this.all.push(it);
    this.meshes.get(id)!.visible = true;
    const rot = o.rot ?? _q.identity();
    const body = g.physics.body(o.pinned ? 'fixed' : 'dynamic', at, rot, (d) => d.setLinearDamping(0.08).setAngularDamping(def.shape.t === 'cyl' ? 1.1 : 0.5).setCcdEnabled(def.mass < 0.6));
    it.ent = g.physics.ent('item', body, it);
    it.pinned = !!o.pinned;
    this.addCollider(it, it.ent, def);
    if (o.vel) body.setLinvel(o.vel, true);
    if (o.asleep) body.sleep();
    this.meshes.get(id)!.setColorAt(i, _c.setHex(0xffffff));
    this.meshes.get(id)!.instanceColor!.needsUpdate = true;
    this.recolor(it);
    this.place(it);
    return it;
  }

  private addCollider(it: Item, ent: Ent, d: ItemDef, at?: V3, rot?: RAPIER.Rotation) {
    const s = d.shape;
    const shape =
      s.t === 'box' ? RAPIER.ColliderDesc.cuboid(s.w / 2, s.h / 2, s.d / 2) : s.t === 'cyl' ? RAPIER.ColliderDesc.cylinder(s.h / 2, s.r) : RAPIER.ColliderDesc.ball(s.r);
    return g.physics.collider(shape, ent, { groups: GROUPS.prop, mass: d.mass, friction: 0.65, bounce: 0.12, events: true, at, rot });
  }

  /** A static copy of an item's geometry, for dressing the ingredient bins. */
  sample(id: string): THREE.BufferGeometry {
    const geo = this.meshes.get(id)!.geometry.clone();
    const cc = COOK_COLORS[id];
    if (cc) {
      const a = geo.attributes.color as THREE.BufferAttribute;
      _c.setHex(cc[0]);
      for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * _c.r, a.getY(i) * _c.g, a.getZ(i) * _c.b);
    }
    return geo;
  }

  setHeld(it: Item, held: object | null) {
    it.held = held;
    it.nudgedAt = -9;
    it.notTheirFault = false;
    it.wake();
    const b = it.ent?.body;
    if (!b) return;
    for (let i = 0; i < b.numColliders(); i++) b.collider(i).setCollisionGroups(held ? GROUPS.held : GROUPS.prop);
  }

  remove(it: Item) {
    if (it.gone) return;
    it.gone = true;
    for (const k of it.stack) this.remove(k);
    if (it.ent) g.physics.remove(it.ent);
    it.ent = null;
    const slots = this.slots.get(it.def.id)!;
    slots[it.slot] = null;
    const m = this.meshes.get(it.def.id)!;
    // Nothing left to draw: do not spend a draw call on it.
    m.visible = slots.some((x) => x);
    m.setMatrixAt(it.slot, HIDE);
    m.instanceMatrix.needsUpdate = true;
    if (it.def.id === 'cup') this.hideLiquid(it.slot);
    this.blobs.forEach((b, i) => {
      if (b.item === it) this.killBlob(i);
    });
    const i = this.all.indexOf(it);
    if (i >= 0) this.all.splice(i, 1);
  }
  private hideLiquid(slot: number) {
    this.liquid.setMatrixAt(slot, HIDE);
    this.liquid.instanceMatrix.needsUpdate = true;
  }
  private killBlob(i: number) {
    const b = this.blobs[i];
    b.on = false;
    b.item = b.bone = null;
    this.blobMesh.setMatrixAt(i, HIDE);
    this.blobMesh.instanceMatrix.needsUpdate = true;
  }

  /** Take an item out of the simulation and let something else (a customer's hand) move it. */
  carry(it: Item, fn: (out: THREE.Matrix4) => void) {
    if (it.ent) g.physics.remove(it.ent);
    it.ent = null;
    it.held = null;
    it.pinned = false;
    it.carrier = fn;
  }
  /** Put a carried item back into the simulation. */
  release(it: Item, at: V3, vel?: V3) {
    it.carrier = null;
    const body = g.physics.body('dynamic', at, _q.identity(), (d) => d.setLinearDamping(0.08).setAngularDamping(0.8));
    it.ent = g.physics.ent('item', body, it);
    this.addCollider(it, it.ent, it.def);
    if (vel) body.setLinvel(vel, true);
    this.place(it);
  }

  // ---- Food stacking ----
  tryStack(it: Item): boolean {
    if (it.gone || it.parent || !it.ent || it.stack.length || it.carrier) return false;
    const closing = it.def.base === 'burger';
    if (!it.def.stack && !closing) return false;
    for (const b of this.all) {
      if (b === it || !b.def.base || b.parent || !b.ent || b.held === it.held && b.held) continue;
      if (closing && (b.def.base !== 'burger' || !b.stack.length)) continue;
      if (b.stack.some((k) => k.def.base) || b.stack.length > 7) continue;
      if (b.def.base === 'dog' && it.def.id === 'patty') continue;
      const dy = it.pos.y - b.pos.y;
      if (dy < -0.01 || dy > b.stackH + 0.13 || Math.hypot(it.pos.x - b.pos.x, it.pos.z - b.pos.z) > 0.09) continue;
      _p.set(0, 1, 0).applyQuaternion(_q.setFromRotationMatrix(b.m));
      if (_p.y < 0.6) continue;
      this.attach(b, it);
      return true;
    }
    return false;
  }
  private attach(b: Item, it: Item) {
    const wasHeld = b.held;
    if (it.ent) g.physics.remove(it.ent);
    it.ent = null;
    it.held = null;
    it.parent = b;
    const th = it.def.stack ?? 0.01;
    const first = b.def.base === 'dog' ? 0.016 : 0.012;
    const y = first + b.stackH + th / 2 + (it.def.base ? 0.004 : 0);
    const yaw = b.def.base === 'dog' && it.def.id === 'sausage' ? 0 : rand(-0.35, 0.35);
    it.offset.makeRotationY(yaw).setPosition(rand(-0.004, 0.004), y, rand(-0.004, 0.004));
    b.stackH += th;
    b.stack.push(it);
    const c = this.addCollider(it, b.ent!, it.def, { x: 0, y, z: 0 });
    if (wasHeld) c.setCollisionGroups(GROUPS.held);
    b.ent!.body.wakeUp();
    g.sfx.splat(b.pos);
    b.dirty = true;
  }
  /** Knock a stack back into its parts. */
  burst(b: Item, vel: V3) {
    const kids = b.stack;
    if (!kids.length) return;
    b.stack = [];
    b.stackH = 0;
    for (const k of kids) {
      k.parent = null;
      const at = k.pos.clone();
      this.release(k, at, { x: vel.x * 0.4 + rand(-1.5, 1.5), y: rand(0.5, 2), z: vel.z * 0.4 + rand(-1.5, 1.5) });
    }
    if (b.ent) while (b.ent.body.numColliders() > 1) g.physics.removeCollider(b.ent.body.collider(1));
    g.sfx.splat(b.pos);
  }

  /** What a customer would say is on the mat. */
  parts(it: Item): FoodPart[] {
    const one = (x: Item): FoodPart => ({ id: x.def.id, cook: x.cook, fried: x.fried, sauces: [...x.sauces], fill: x.level > 0.4 ? x.fill : null });
    return [one(it), ...it.stack.map(one)];
  }

  // ---- Heat ----
  warm(it: Item, dt: number) {
    for (const x of [it, ...it.stack]) {
      if (x.def.cooks) {
        const before = x.cook;
        x.cook = Math.min(2.4, x.cook + dt);
        if (Math.floor(before * 12) !== Math.floor(x.cook * 12)) this.recolor(x);
      }
      if (x.def.volatile) {
        x.heat += dt;
        if (x.heat > 0.85) {
          this.explode(x);
          return;
        }
      }
    }
  }
  fry(it: Item) {
    if (it.fried) return;
    if (it.def.id === 'potato') {
      const p = it.pos.clone();
      this.remove(it);
      const f = this.spawn('fries', { x: p.x, y: p.y + 0.12, z: p.z }, { vel: hop(p) });
      f.fried = true;
      return;
    }
    for (const x of [it, ...it.stack]) {
      x.fried = true;
      if (x.def.cooks) x.cook = Math.max(x.cook, 1);
      this.recolor(x);
    }
    it.wake();
    it.ent?.body.setLinvel(hop(it.pos), true);
  }
  explode(it: Item) {
    const p = it.pos.clone();
    const drink = it.def.id;
    this.remove(it.root());
    g.fx.blast(p, 1.5, 3.4);
    g.fx.emit('goo', p, 18, drink === 'soup' ? 0xc8641e : drink === 'energy' ? 0xb8f818 : 0x5a1a10, 3.4);
    g.director.note('Something exploded. Again.');
  }
  recolor(it: Item) {
    const cc = COOK_COLORS[it.def.id];
    _c.setHex(0xffffff);
    if (cc) {
      const [a, b, c] = cc;
      if (it.cook < 1) _c.setHex(a).lerp(_c2.setHex(b), it.cook);
      else _c.setHex(b).lerp(_c2.setHex(c), clamp(it.cook - 1, 0, 1));
    }
    if (it.fried && it.def.id !== 'fries') _c.multiply(_c2.setHex(0xe0922e)).lerp(_c2.setHex(0xd98a2a), 0.35);
    const m = this.meshes.get(it.def.id)!;
    m.setColorAt(it.slot, _c);
    m.instanceColor!.needsUpdate = true;
  }

  // ---- Sauce ----
  blob(at: V3, color: number, size: number, onItem: Item | null, bone: THREE.Matrix4 | null) {
    const i = (this.bi = (this.bi + 1) % BLOBS);
    const b = this.blobs[i];
    b.on = true;
    b.item = onItem;
    b.bone = bone;
    _m.compose(_p.set(at.x, at.y, at.z), _q.identity(), new THREE.Vector3(size * rand(0.8, 1.3), size * 0.55, size * rand(0.8, 1.3)));
    const par = onItem ? onItem.m : bone;
    b.local.copy(_m);
    if (par) b.local.premultiply(par.clone().invert());
    this.blobMesh.setMatrixAt(i, _m);
    this.blobMesh.setColorAt(i, _c.setHex(color));
    this.blobMesh.instanceColor!.needsUpdate = true;
    this.blobMesh.instanceMatrix.needsUpdate = true;
  }
  dropBlobsOn(bones: Set<THREE.Matrix4>) {
    this.blobs.forEach((b, i) => {
      if (b.bone && bones.has(b.bone)) this.killBlob(i);
    });
  }

  // ---- Queries ----
  inZone(z: Box3): Item[] {
    return this.all.filter((i) => !i.parent && !i.carrier && inBox(i.pos, z));
  }
  nearest(at: V3, r: number, ok: (i: Item) => boolean): Item | null {
    let best: Item | null = null;
    let bd = r;
    for (const i of this.all) {
      if (i.parent || i.carrier || !ok(i)) continue;
      const d = Math.hypot(i.pos.x - at.x, i.pos.y - at.y, i.pos.z - at.z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  /** Palm-to-surface distance, so big things are as easy to grab as small ones. */
  grabbable(at: V3, r: number): { item: Item; d: number } | null {
    let best: Item | null = null;
    let bd = r;
    for (const i of this.all) {
      if (i.parent || i.carrier) continue;
      const raw = Math.hypot(i.pos.x - at.x, i.pos.y - at.y, i.pos.z - at.z);
      const rr = reach(i.def);
      if (raw > r + rr) continue;
      let d = raw;
      if (i.ent) {
        const col = i.ent.body.collider(0);
        const pr = col.projectPoint({ x: at.x, y: at.y, z: at.z }, true);
        if (pr) d = Math.hypot(pr.point.x - at.x, pr.point.y - at.y, pr.point.z - at.z) + raw * 0.05;
      }
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best && { item: best, d: bd };
  }
  wakeNear(p: V3, r: number) {
    for (const i of this.all) if (i.ent && !i.pinned && Math.hypot(i.pos.x - p.x, i.pos.z - p.z) < r) i.ent.body.wakeUp();
  }
  cashBurst(p: V3, n: number) {
    for (let i = 0; i < n; i++) {
      const c = this.spawn('cash', { x: p.x + rand(-0.1, 0.1), y: p.y + 0.3 + i * 0.03, z: p.z + rand(-0.1, 0.1) }, { vel: { x: rand(-2.5, 2.5), y: rand(1, 4), z: rand(-2.5, 2.5) } });
      // It says it is out of money. It is nearly right.
      c.value = 2;
    }
  }

  // ---- Setup ----
  /** Weapons the clerk has paid for, each in its own place on the back wall. */
  hang(id: string) {
    const [x, y] = PEGS[id];
    this.spawn(id, { x, y, z: ROOM.z1 - 0.13 }, { pinned: true, rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, -Math.PI / 2)) });
  }
  restock(owned: string[]) {
    for (const i of [...this.all]) this.remove(i);
    for (let i = 0; i < BLOBS; i++) this.killBlob(i);
    const shelf = PRODUCTS.filter((p) => p.where === 'shelf');
    const LEVELS = [0.212, 0.582, 0.962];
    let k = 0;
    for (const gd of GONDOLAS)
      for (const s of [-1, 1])
        for (const y of LEVELS) {
          const d = shelf[(k * 4 + (s > 0 ? 1 : 0)) % shelf.length];
          k++;
          const flat = d.id === 'mag';
          for (let i = 0; i < 5; i++) {
            if (Math.random() < 0.06) continue;
            // Labels face the aisle.
            const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (s * Math.PI) / 2 + rand(-0.1, 0.1));
            if (flat) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
            const hh = flat && d.shape.t === 'box' ? d.shape.d / 2 : halfH(d);
            this.spawn(d.id, { x: gd.x + s * 0.185, y: y + hh + 0.002, z: gd.z - 0.86 + i * 0.43 }, { rot: q, asleep: true });
          }
        }
    const cold = PRODUCTS.filter((p) => p.where === 'cooler');
    [0.222, 0.737, 1.197, 1.637].forEach((y, l) => {
      for (let i = 0; i < 11; i++) {
        const d = cold[(Math.floor(i / 2.2) + l * 2) % cold.length];
        this.spawn(d.id, { x: COOLER.x + 0.12, y: y + halfH(d) + 0.002, z: COOLER.z - 1.55 + i * 0.31 }, { asleep: true, rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2) });
      }
    });

    const back = ROOM.z1 - 0.13;
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, -Math.PI / 2));
    this.spawn('fish', { x: 0.02, y: 2.04, z: back }, { pinned: true, rot: flat });
    for (const id of owned) if (id in PEGS) this.hang(id);
    this.spawn('pan', { x: -1.36, y: 1.55, z: back }, { pinned: true, rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, Math.PI)) });
    this.spawn('extinguisher', { x: 1.95, y: 1.45, z: back }, { pinned: true });
    this.spawn('spatula', { x: -1.32, y: TOP + 0.012, z: 3.4 }, { asleep: true, rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.4)) });
    this.spawn('ketchup', { x: -1.04, y: TOP + 0.102, z: 1.86 }, { asleep: true });
    this.spawn('mustard', { x: -1.14, y: TOP + 0.102, z: 1.86 }, { asleep: true });
    this.spawn('gun', { x: SPOT.gun.x, y: TOP + 0.145, z: SPOT.gun.z }, { pinned: true });
    this.spawn('torch', { x: SPOT.torch.x, y: TOP + 0.03 + 0.1, z: SPOT.torch.z }, { pinned: true, rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI) });
    this.spawn('radio', { x: SPOT.radio.x, y: TOP + 0.087, z: SPOT.radio.z }, { asleep: true, rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5) });
    this.spawn('phone', { x: SPOT.phone.x, y: TOP + 0.075, z: SPOT.phone.z }, { pinned: true, rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.PI / 2)) });
    // Whatever the last clerk left under the counter.
    for (const [id, x, z] of [['bleach', -0.57, 3.49], ['beer', -0.39, 3.51], ['tp', -0.15, 3.45], ['pet', 0.03, 3.49]] as const) this.spawn(id, { x, y: CUPBOARD.y0 + halfH(DEFS[id]) + 0.002, z }, { asleep: true, rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI) });
    this.spawn('trash', { x: 2.1, y: 0.252, z: 2.2 }, { asleep: true });
    this.spawn('wetsign', { x: -4.2, y: 0.31, z: 1.5 }, { asleep: true, rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5) });
    for (const [x, y, z] of [[4.6, 0.202, 2.9], [4.55, 0.202, 3.35], [4.6, 0.606, 3.12], [-4.9, 0.202, 3.3]]) this.spawn('crate', { x, y, z }, { asleep: true, rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(-0.2, 0.2)) });
  }

  /** Any product still on a shelf of the given kind, or a random one if that has sold out. */
  findProduct(id: string): Item | null {
    const free = this.all.filter((i) => i.def.price !== undefined && !i.held && !i.parent && !i.carrier && !i.brought && i.ent && i.pos.z < 1 && i.pos.z > ROOM.z0);
    return pick(free.filter((i) => i.def.id === id)) ?? pick(free) ?? null;
  }

  private place(it: Item) {
    if (it.parent) it.m.multiplyMatrices(it.parent.m, it.offset);
    else if (it.carrier) it.carrier(it.m);
    else if (it.ent) {
      _p.copy(it.ent.body.translation() as THREE.Vector3);
      _q.copy(it.ent.body.rotation() as THREE.Quaternion);
      it.m.compose(_p, _q, ONE);
    }
    it.pos.setFromMatrixPosition(it.m);
    const mesh = this.meshes.get(it.def.id)!;
    mesh.setMatrixAt(it.slot, it.stack.length && it.def.base === 'burger' ? _m.multiplyMatrices(it.m, FLIPPED) : it.m);
    mesh.instanceMatrix.needsUpdate = true;
    if (it.def.id === 'cup') this.pourCheck(it);
  }

  private pourCheck(it: Item) {
    if (it.level <= 0.02 || !it.fill) return this.hideLiquid(it.slot);
    _p.set(0, 1, 0).transformDirection(it.m);
    if (_p.y < 0.25 && !it.carrier) {
      it.level -= g.dt * 1.4;
      _p.multiplyScalar(0.07).add(it.pos);
      g.fx.emit('goo', _p, 2, FILL_COLOR[it.fill], 0.4);
      if (it.level <= 0.02) return this.hideLiquid(it.slot);
    }
    const s = 0.8 + it.level * 0.2;
    this.liquid.setMatrixAt(it.slot, _m.copy(it.m).multiply(new THREE.Matrix4().makeScale(s, 1, s).setPosition(0, -0.05 + it.level * 0.095, 0)));
    this.liquid.setColorAt(it.slot, _c.setHex(FILL_COLOR[it.fill]));
    this.liquid.instanceMatrix.needsUpdate = this.liquid.instanceColor!.needsUpdate = true;
  }

  update() {
    for (const it of [...this.all]) {
      if (it.gone) continue;
      if (it.ent && !it.dirty && (it.pinned || it.ent.body.isSleeping()) && it.level <= 0) continue;
      it.dirty = false;
      this.place(it);
      if (it.pos.y < -2 || Math.abs(it.pos.x) > 26 || Math.abs(it.pos.z) > 28) {
        if (!it.held) this.remove(it.root());
        continue;
      }
      if (it.ent && g.lowPower && (it.held || (it.pos.y < 1.2 && it.def.mass > 0.3))) g.fx.shadow(it.pos, reach(it.def) * 0.9);
    }
    let any = false;
    this.blobs.forEach((b, i) => {
      const par = b.item ? b.item.m : b.bone;
      if (!b.on || !par) return;
      this.blobMesh.setMatrixAt(i, _m.multiplyMatrices(par, b.local));
      any = true;
    });
    if (any) this.blobMesh.instanceMatrix.needsUpdate = true;
  }
}
