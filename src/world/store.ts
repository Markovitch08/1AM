import * as THREE from 'three';
import { FILTH } from './grime';
import { g } from '../core/ctx';
import { at, ball, box, cyl, merge } from '../core/build';
import { GROUPS, RAPIER, type Ent } from '../core/physics';
import { age, asphaltTexture, ceilingTexture, floorTexture, matGlow, matProp, uvOf } from '../core/textures';
import { Panel, wrap } from '../core/ui';
import { clamp, damp, lerp, rand, type V3 } from '../core/util';
import { glow, lit } from './light';
import { COOLER, COUNTERS, CUPBOARD, DOOR, GONDOLAS, LAMPS, ROOM, SHAFT, TOP, type Rect } from './layout';

const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const WALL_H = 2.5;

/** A wall section or window pane that can be thrown through. */
export class WallPanel {
  broken = false;
  ent: Ent;
  private dents = 0;
  private dentedAt = -9;
  constructor(
    readonly kind: 'wall' | 'glass',
    readonly pos: THREE.Vector3,
    readonly yaw: number,
    readonly w: number,
    readonly h: number,
    private mesh: THREE.InstancedMesh,
    private idx: number,
  ) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const body = g.physics.body('fixed', pos, q);
    this.ent = g.physics.ent('panel', body, this);
    g.physics.collider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, kind === 'glass' ? 0.025 : 0.07), this.ent, { groups: GROUPS.furn, events: true, friction: 0.4 });
    this.show();
    const side = Math.abs(Math.sin(yaw)) > 0.5;
    g.nav.add({ x: pos.x, z: pos.z, w: side ? 0.16 : w, d: side ? w : 0.16, solid: () => !this.broken });
  }
  private show() {
    const m = new THREE.Matrix4().makeRotationY(this.yaw).setPosition(this.pos);
    if (this.kind === 'glass') m.scale(new THREE.Vector3(this.w, this.h, 1));
    this.mesh.setMatrixAt(this.idx, m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** `power` is roughly mass times speed. Returns true if this blow broke it. */
  impact(power: number, vel: V3): boolean {
    if (this.broken) return false;
    // A wall wants a whole body, thrown hard. Fists and bats only knock dust out of it.
    const glass = this.kind === 'glass';
    const limit = glass ? 3.2 : 21;
    if (power > limit) {
      this.smash(vel);
      return true;
    }
    // One bump is one dent, however many times it rattles.
    if (power < limit * (glass ? 0.5 : 0.6) || g.time - this.dentedAt < 0.25) return false;
    this.dentedAt = g.time;
    if (++this.dents >= (glass ? 3 : 5)) {
      this.smash(vel);
      return true;
    }
    if (!glass) g.fx.emit('dust', this.pos, 8, 0xc9c4b0, 1.4);
    return false;
  }
  smash(vel: V3) {
    if (this.broken) return;
    this.broken = true;
    this.ent.body.setEnabled(false);
    this.mesh.setMatrixAt(this.idx, HIDE);
    this.mesh.instanceMatrix.needsUpdate = true;
    g.nav.dirty = true;
    const glass = this.kind === 'glass';
    const nx = glass ? 5 : 3;
    const ny = glass ? 4 : 5;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const lx = ((i + 0.5) / nx - 0.5) * this.w;
        const ly = ((j + 0.5) / ny - 0.5) * this.h;
        const p = { x: this.pos.x + lx * c, y: this.pos.y + ly, z: this.pos.z - lx * s };
        const k = rand(0.25, 0.8);
        g.fx.chunk(
          p,
          glass
            ? { x: (this.w / nx) * rand(0.4, 0.95), y: (this.h / ny) * rand(0.4, 0.95), z: 0.012 }
            : { x: (this.w / nx) * rand(0.7, 0.98), y: (this.h / ny) * rand(0.7, 0.98), z: 0.1 },
          glass ? 0x9fd6dd : j < 2 ? 0x2c8f86 : 0xd9dcc6,
          { x: vel.x * k + rand(-1, 1), y: vel.y * k + rand(0, 1.6), z: vel.z * k + rand(-1, 1) },
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw),
        );
      }
    if (glass) {
      g.sfx.glass(this.pos);
      g.fx.emit('spark', this.pos, 26, 0xc8f4ff, 4);
    } else {
      g.sfx.crash(this.pos);
      g.fx.emit('dust', this.pos, 22, 0xc9c4b0, 2.2);
    }
    g.director?.damage(glass ? 120 : 180, glass ? 'window' : 'wall');
  }
  repair() {
    this.dents = 0;
    if (!this.broken) return;
    this.broken = false;
    this.ent.body.setEnabled(true);
    this.show();
  }
}

type FurnKind = 'gondola' | 'arcade' | 'atm' | 'ice';
const FURN_COST: Record<FurnKind, number> = { gondola: 90, arcade: 400, atm: 650, ice: 140 };

/** Heavy loose furniture: shove it, tip it, or put somebody through it. */
export class Furn {
  /** When it was last hit, blown or pulled about. Only then can it hurt whoever it meets. */
  stirredAt = -9;
  /** Set going by a monster, so nobody it lands on blames the player. */
  notTheirFault = false;
  broken = false;
  ent!: Ent;
  mesh: THREE.Mesh;
  private home: THREE.Matrix4;
  private hp = 1;
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  constructor(readonly kind: FurnKind, readonly rect: Rect, readonly h: number, geo: THREE.BufferGeometry) {
    this.mesh = new THREE.Mesh(geo, matProp);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.home = new THREE.Matrix4().makeTranslation(rect.x, 0, rect.z);
    g.scene.add(this.mesh);
    this.spawn();
    g.nav.add({ ...rect, solid: () => !this.broken && this.standing() });
  }
  private spawn() {
    const body = g.physics.body('fixed', { x: this.rect.x, y: 0.001, z: this.rect.z }, undefined, (d) => d.setLinearDamping(0.3).setAngularDamping(0.8));
    this.loose = false;
    this.ent = g.physics.ent('furn', body, this);
    const { w, d } = this.rect;
    const add = (hx: number, hy: number, hz: number, y: number, mass: number, x = 0) =>
      g.physics.collider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), this.ent, { groups: GROUPS.furn, mass, at: { x, y, z: 0 }, friction: 0.75, events: true });
    if (this.kind === 'gondola') {
      add(w / 2, 0.1, d / 2, 0.1, 16);
      add(0.02, 0.6, d / 2, 0.8, 5);
      for (const y of [0.565, 0.945]) add(w / 2, 0.015, d / 2, y, 2.4);
    } else add(w / 2, this.h / 2, d / 2, this.h / 2, this.kind === 'atm' ? 40 : 26);
    this.mesh.matrix.copy(this.home);
    this.mesh.visible = true;
    this.mesh.matrixWorldNeedsUpdate = true;
  }
  standing() {
    const r = this.ent.body.rotation();
    return 1 - 2 * (r.x * r.x + r.z * r.z) > 0.8;
  }
  /** Shrugs off being brushed past, but a proper shove sends it over. */
  private loose = false;
  loosen(vel?: V3, byMonster = false) {
    this.stirredAt = g.time;
    this.notTheirFault = byMonster;
    if (this.broken || this.loose) return;
    this.loose = true;
    const b = this.ent.body;
    b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    g.physics.retype(this.ent);
    if (!vel) return;
    b.setLinvel({ x: vel.x * 0.14, y: 0.2, z: vel.z * 0.14 }, true);
    b.setAngvel({ x: vel.z * 0.24, y: 0, z: -vel.x * 0.24 }, true);
    g.items.wakeNear({ x: this.rect.x, y: 0.7, z: this.rect.z }, 1.6);
  }
  impact(power: number, vel: V3, byMonster = false): boolean {
    if (this.broken) return false;
    if (power > 3) this.loosen(vel, byMonster);
    if (this.kind === 'arcade' && power > 1) {
      g.sfx.jingle(power > 6);
      g.fx.emit('spark', this.ent.body.translation(), 6, 0xff4fa0, 3);
    }
    if (power < 10) {
      this.hp -= Math.max(0, power - 4) * 0.02;
      if (this.hp > 0) return false;
    }
    this.smash(vel);
    return true;
  }
  smash(vel: V3) {
    if (this.broken) return;
    this.broken = true;
    const t = this.ent.body.translation();
    const m = this.mesh.matrix;
    const q = this.q.setFromRotationMatrix(m);
    const bits: [number, number, number, number, number, number, number][] = [];
    const { w, d } = this.rect;
    if (this.kind === 'gondola') {
      for (const y of [0.1, 0.565, 0.945]) for (const s of [-1, 1]) bits.push([0, y, s * d * 0.25, w, 0.04, d * 0.48, 0xe7e2d2]);
      for (const s of [-1, 0, 1]) bits.push([0, 0.8, (s * d) / 3, 0.04, 1.2, d * 0.32, 0x2c8f86]);
    } else {
      const c = { arcade: 0x5b2a86, atm: 0x1b4c8c, ice: 0xdcecf4, gondola: 0 }[this.kind];
      for (const y of [0.25, 0.75]) for (const s of [-1, 1]) for (const f of [-1, 1]) bits.push([s * w * 0.25, y * this.h, f * d * 0.25, w * 0.45, this.h * 0.4, d * 0.3, c]);
    }
    for (const [x, y, z, sx, sy, sz, c] of bits) {
      this.v.set(x, y, z).applyMatrix4(m);
      g.fx.chunk(this.v, { x: sx, y: sy, z: sz }, c, { x: vel.x * 0.5 + rand(-1, 1), y: vel.y * 0.4 + rand(0.5, 2), z: vel.z * 0.5 + rand(-1, 1) }, q);
    }
    this.mesh.visible = false;
    g.nav.dirty = true;
    const p = { x: t.x, y: 0.7, z: t.z };
    g.sfx.crash(p);
    g.fx.emit('dust', p, 16, 0xb8b09a, 2);
    g.physics.remove(this.ent);
    g.items.wakeNear(p, 1.6);
    if (this.kind === 'atm') g.items.cashBurst(p, 9);
    g.director?.damage(FURN_COST[this.kind], this.kind === 'gondola' ? 'shelf' : this.kind);
  }
  repair() {
    if (!this.broken) g.physics.remove(this.ent);
    this.broken = false;
    this.hp = 1;
    this.spawn();
  }
  private was = true;
  sync() {
    if (this.broken || !this.loose || this.ent.body.isSleeping()) return;
    const b = this.ent.body;
    this.v.copy(b.translation() as THREE.Vector3);
    this.q.copy(b.rotation() as THREE.Quaternion);
    this.mesh.matrix.compose(this.v, this.q, ONE);
    this.mesh.matrixWorldNeedsUpdate = true;
    const up = this.standing();
    if (up !== this.was) {
      this.was = up;
      g.nav.dirty = true;
      if (!up) g.sfx.crash(this.v);
    }
    if (this.v.y < -4) b.setTranslation({ x: this.rect.x, y: 0.2, z: this.rect.z }, true);
  }
}
const ONE = new THREE.Vector3(1, 1, 1);

class Door {
  locked = false;
  broken = false;
  hp = 6;
  private t = 0;
  private leaves: { mesh: THREE.Mesh; ent: Ent; side: number }[] = [];
  constructor() {
    const frame = 0x2b3439;
    for (const side of [-1, 1]) {
      const geo = merge(
        at(box(0.7, 0.07, 0.05, frame), 0, 1.13),
        at(box(0.7, 0.12, 0.05, frame), 0, -1.1),
        at(box(0.06, 2.3, 0.05, frame), -0.32),
        at(box(0.06, 2.3, 0.05, frame), 0.32),
        at(box(0.05, 0.5, 0.09, 0xef6a3d), side * -0.26, -0.05),
      );
      const mesh = new THREE.Mesh(geo, matProp);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 2.1), glassMat());
      pane.renderOrder = 3;
      mesh.add(pane);
      g.scene.add(mesh);
      const body = g.physics.body('kinematic', { x: side * 0.35, y: 1.15, z: DOOR.z });
      const ent = g.physics.ent('panel', body, this);
      g.physics.collider(RAPIER.ColliderDesc.cuboid(0.35, 1.15, 0.03), ent, { groups: GROUPS.furn, events: true });
      this.leaves.push({ mesh, ent, side });
    }
    g.nav.add({ x: 0, z: DOOR.z, w: 1.4, d: 0.12, solid: () => this.locked && !this.broken });
  }
  setLocked(v: boolean) {
    this.locked = v;
    g.nav.dirty = true;
  }
  get open() {
    return this.broken || this.t > 0.6;
  }
  impact(power: number, vel: V3) {
    if (this.broken || this.t > 0.5) return false;
    this.hp -= power > 3 ? 3 : power > 1 ? 1 : 0;
    if (power > 6 || this.hp <= 0) this.smash(vel);
    return this.broken;
  }
  smash(vel: V3) {
    if (this.broken) return;
    this.broken = true;
    this.locked = false;
    g.nav.dirty = true;
    const p = { x: 0, y: 1.2, z: DOOR.z };
    for (const l of this.leaves) {
      l.mesh.visible = false;
      l.ent.body.setEnabled(false);
      for (let i = 0; i < 9; i++)
        g.fx.chunk(
          { x: l.side * 0.35 + rand(-0.3, 0.3), y: rand(0.2, 2.2), z: DOOR.z },
          { x: rand(0.1, 0.3), y: rand(0.1, 0.35), z: 0.012 },
          0x9fd6dd,
          { x: vel.x * 0.5 + rand(-1, 1), y: rand(0, 2), z: vel.z * 0.5 + rand(-1, 1) },
        );
    }
    g.sfx.glass(p);
    g.fx.emit('spark', p, 24, 0xc8f4ff, 4);
    g.director?.damage(200, 'front door');
  }
  repair() {
    this.broken = false;
    this.locked = false;
    this.hp = 6;
    g.nav.dirty = true;
    for (const l of this.leaves) {
      l.mesh.visible = true;
      l.ent.body.setEnabled(true);
    }
  }
  update(dt: number, wanted: boolean) {
    if (this.broken) return;
    const to = wanted && !this.locked ? 1 : 0;
    if (to && this.t < 0.02) g.sfx.whoosh({ x: 0, y: 1.2, z: DOOR.z }, 0.8);
    this.t += (to - this.t) * damp(7, dt);
    for (const l of this.leaves) {
      const x = l.side * (0.35 + this.t * 0.66);
      l.mesh.position.set(x, 1.15, DOOR.z);
      l.ent.body.setNextKinematicTranslation({ x, y: 1.15, z: DOOR.z });
    }
  }
}

let _glass: THREE.MeshLambertMaterial;
const glassMat = () =>
  (_glass ??= new THREE.MeshLambertMaterial({ color: 0x8fc7d6, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, emissive: 0x16303a }));

export class Store {
  walls: WallPanel[] = [];
  furn: Furn[] = [];
  door!: Door;
  /** 0 = blackout, 1 = normal. */
  power = 1;
  /** 0 = normal night, 1 = the wrong hour. */
  creep = 0;
  /** 0 = night, 1 = sunrise. */
  dawn = 0;
  private powerNow = 1;
  private creepNow = 0;
  private flickUntil = 0;
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private tubes!: THREE.InstancedMesh;
  /** The switch on the wall, and what the lamps have made of it so far. */
  lightsOn = true;
  private switched = 1;
  private neonMat!: THREE.MeshBasicMaterial;
  private coolerMat!: THREE.MeshBasicMaterial;
  private clock = new Panel(1.0, 0.36, 256, 92);
  private clockText = '';
  private incident = new Panel(0.8, 0.5, 384, 240);

  constructor() {
    this.shell();
    this.outside();
    this.furniture();
    this.lights();
    this.posters();
  }

  private shell() {
    const R = ROOM;
    const W = R.x1 - R.x0;
    const D = R.z1 - R.z0;
    const cx = 0;
    const cz = (R.z0 + R.z1) / 2;
    const P = g.physics;

    // Big ground slab: same height indoors and out, so you can be thrown into the car park.
    P.staticBox(0, -0.5, -3, 60, 1, 60, 0.9);
    P.staticBox(cx, R.h + 0.25, cz, W, 0.5, D);

    const blocks: [number, number, number, number][] = [...Object.values(COUNTERS), ...GONDOLAS, COOLER].map((r) => [r.x, r.z, r.w, r.d]);
    blocks.push([0, R.z0, W, 0.2], [0, R.z1, W, 0.2], [R.x0, cz, 0.2, D], [R.x1, cz, 0.2, D]);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), lit(new THREE.MeshLambertMaterial({ map: floorTexture(R.x0, R.z0, W, D, blocks) }), 0.55));
    floor.position.set(cx, 0.002, cz);
    floor.receiveShadow = true;
    const ct = ceilingTexture();
    ct.repeat.set(W / 1.2, D / 1.2);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), lit(new THREE.MeshLambertMaterial({ map: ct }), 0.7));
    ceil.position.set(cx, R.h, cz);
    g.scene.add(floor, ceil);

    // Breakable walls: an interior skin and a brick skin, one instance per section.
    const wallGeo = merge(
      at(box(1.125, WALL_H, 0.06, 0xffffff, 0, uvOf('wall')), 0, 0, 0.035),
      at(box(1.125, WALL_H, 0.07, 0xb0b0b0, 0, uvOf('brick')), 0, 0, -0.03),
    );
    const west = Math.round(D / 1.125);
    const back = 10;
    const wallMesh = new THREE.InstancedMesh(wallGeo, matProp, west * 2 + back);
    wallMesh.receiveShadow = true;
    wallMesh.frustumCulled = false;
    let i = 0;
    for (let k = 0; k < west; k++) {
      const z = R.z0 + 1.125 * (k + 0.5);
      this.walls.push(new WallPanel('wall', new THREE.Vector3(R.x0 - 0.02, WALL_H / 2, z), Math.PI / 2, 1.125, WALL_H, wallMesh, i++));
      this.walls.push(new WallPanel('wall', new THREE.Vector3(R.x1 + 0.02, WALL_H / 2, z), -Math.PI / 2, 1.125, WALL_H, wallMesh, i++));
    }
    for (let k = 0; k < back; k++)
      this.walls.push(new WallPanel('wall', new THREE.Vector3(R.x0 + 1.125 * (k + 0.44), WALL_H / 2, R.z1 + 0.02), Math.PI, 1.125, WALL_H, wallMesh, i++));
    wallMesh.layers.enable(3);
    g.scene.add(wallMesh);

    // Windows.
    const glassMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.02), glassMat(), 6);
    glassMesh.frustumCulled = false;
    glassMesh.renderOrder = 3;
    let gi = 0;
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) this.walls.push(new WallPanel('glass', new THREE.Vector3(s * (0.75 + 1.58 * (k + 0.5)), 1.35, R.z0), 0, 1.54, 1.86, glassMesh, gi++));
    g.scene.add(glassMesh);

    const parts: THREE.BufferGeometry[] = [];
    const solid = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, bevel = 0) => {
      parts.push(at(box(w, h, d, c, bevel), x, y, z));
      P.staticBox(x, y, z, w, h, d);
    };
    // Wall header band, studs behind the panels, window frames.
    solid(R.x0, 2.75, cz, 0.16, 0.5, D, 0x1d5f5a);
    solid(R.x1, 2.75, cz, 0.16, 0.5, D, 0x1d5f5a);
    solid(0, 2.75, R.z1, W, 0.5, 0.16, 0x1d5f5a);
    solid(0, 2.65, R.z0, W, 0.7, 0.2, 0x1d5f5a);
    parts.push(at(box(W, 0.06, 0.22, 0xef6a3d), 0, 2.3, R.z0));
    for (const s of [-1, 1]) {
      solid(s * 3.1, 0.2, R.z0, 4.8, 0.4, 0.2, 0x2c8f86);
      for (let k = 0; k <= 3; k++) solid(s * (0.73 + 1.585 * k), 1.35, R.z0, 0.07, 1.92, 0.12, 0x2b3439);
      for (let k = 0; k <= west; k++) parts.push(at(box(0.05, WALL_H, 0.05, 0x6e5233), s * (R.x1 + 0.02), WALL_H / 2, R.z0 + 1.125 * k));
    }
    for (let k = 0; k <= back; k++) parts.push(at(box(0.05, WALL_H, 0.05, 0x6e5233), R.x0 + 1.125 * k - 0.06, WALL_H / 2, R.z1 + 0.02));

    // Counters: bevelled tops, kick plates and a coloured stripe facing the customers.
    const top = 0xe9e4d2;
    const counter = (r: Rect, face: number) => {
      parts.push(at(box(r.w - 0.06, TOP - 0.1, r.d - 0.06, [0x10363a, face]), r.x, (TOP - 0.1) / 2 + 0.05, r.z));
      parts.push(at(box(r.w + 0.02, 0.05, r.d + 0.02, top, 0.02), r.x, TOP - 0.025, r.z));
      P.staticBox(r.x, TOP / 2, r.z, r.w, TOP, r.d, 0.9);
      g.nav.add({ ...r });
    };
    counter(COUNTERS.front, 0x2c8f86);
    counter(COUNTERS.left, 0x2c8f86);
    counter(COUNTERS.right, 0x2c8f86);
    // The kitchen one is hollow behind its double doors.
    const K = COUNTERS.kitchen;
    const C0 = CUPBOARD;
    const [kx0, kx1, kz0, kz1] = [K.x - K.w / 2, K.x + K.w / 2, K.z - K.d / 2, K.z + K.d / 2];
    const back2 = kz1 - 0.03;
    const carcass = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, collide = true) => {
      parts.push(at(box(x1 - x0, y1 - y0, z1 - z0, [0x3a3f3c, 0x8b979b]), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
      if (collide) P.staticBox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0.9);
    };
    // The worktop goes round the shaft the machines ride in.
    const H = SHAFT;
    for (const [x0, x1, z0, z1] of [[kx0, H.x0, kz0, kz1], [H.x1, kx1, kz0, kz1], [H.x0, H.x1, kz0, H.z0], [H.x0, H.x1, H.z1, kz1]]) {
      parts.push(at(box(x1 - x0 + 0.004, 0.05, z1 - z0 + 0.01, top), (x0 + x1) / 2, TOP - 0.025, (z0 + z1) / 2));
      P.staticBox((x0 + x1) / 2, (TOP + C0.y1) / 2, (z0 + z1) / 2, x1 - x0, TOP - C0.y1, z1 - z0, 0.9);
    }
    const face = kz0 + 0.03;
    carcass(kx0 + 0.03, C0.x0, 0.05, TOP - 0.05, face, back2);
    carcass(C0.x1, H.x0, 0.05, TOP - 0.05, face, back2);
    carcass(H.x1, kx1 - 0.03, 0.05, TOP - 0.05, face, back2);
    // In front of the shaft, and its floor.
    carcass(H.x0, H.x1, 0.05, TOP - 0.05, kz0 + 0.005, H.z0);
    carcass(H.x0, H.x1, 0.02, 0.12, H.z0, back2);
    carcass(C0.x0, C0.x1, C0.y1, TOP - 0.05, face, back2, false);
    carcass(C0.x0, C0.x1, 0.02, C0.y0, face, back2);
    carcass(C0.x0, C0.x1, C0.y0, C0.y1, C0.z1, back2);
    g.nav.add({ ...K });
    parts.push(at(box(3.5, 0.1, 0.03, 0xef6a3d), 0, 0.62, COUNTERS.front.z - 0.31));
    parts.push(at(box(3.5, 0.05, 0.03, 0xf3c51b), 0, 0.52, COUNTERS.front.z - 0.31));
    // Stainless splashback behind the kitchen counter.
    parts.push(at(box(3.46, 0.55, 0.02, 0xa9b6ba), 0, TOP + 0.3, R.z1 - 0.08));

    // Drinks cooler: a lit, open-fronted cabinet.
    const c = COOLER;
    solid(c.x, 0.11, c.z, c.w, 0.22, c.d, 0x20292e);
    solid(c.x, 2.12, c.z, c.w, 0.2, c.d, 0xef6a3d, 0.03);
    solid(c.x - 0.33, 1.1, c.z, 0.05, 1.9, c.d, 0x20292e);
    for (const s of [-1, 1]) solid(c.x, 1.1, c.z + (s * c.d) / 2, c.w, 1.9, 0.06, 0x20292e);
    for (const y of [0.72, 1.18, 1.62]) solid(c.x, y, c.z, c.w - 0.06, 0.03, c.d - 0.06, 0xcfe4ea);
    g.nav.add({ ...c });
    this.coolerMat = new THREE.MeshBasicMaterial({ color: 0xbdf4ff, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(c.d - 0.1, 1.76).rotateY(Math.PI / 2), this.coolerMat);
    glow.position.set(c.x - 0.29, 1.13, c.z);
    g.scene.add(glow);

    // Light fittings.
    for (const [x, z] of LAMPS) parts.push(at(box(1.3, 0.06, 0.36, 0x59635f), x, R.h - 0.03, z));
    this.tubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.03, 0.26), new THREE.MeshBasicMaterial({ toneMapped: false }), LAMPS.length);
    LAMPS.forEach(([x, z], k) => {
      this.tubes.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, R.h - 0.07, z));
      this.tubes.setColorAt(k, new THREE.Color(0xffffff));
    });
    this.tubes.frustumCulled = false;
    this.tubes.layers.enable(3);
    g.scene.add(this.tubes);

    // Menu fascia over the pit, seen from the shop side and from below.
    parts.push(at(box(3.7, 0.34, 0.06, 0xef6a3d, 0.02), 0, 2.72, 1.4));
    const mesh = new THREE.Mesh(merge(...parts), matProp);
    mesh.castShadow = mesh.receiveShadow = true;
    g.scene.add(mesh);
    this.door = new Door();
  }

  private outside() {
    const at2 = asphaltTexture();
    at2.repeat.set(26, 26);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), lit(new THREE.MeshLambertMaterial({ map: at2, color: 0x9aa3b5 }), 0.6));
    ground.position.set(0, -0.012, -3);
    g.scene.add(ground);

    const parts: THREE.BufferGeometry[] = [];
    const glow: THREE.BufferGeometry[] = [];
    parts.push(at(box(12, 0.02, 1.3, 0x7d8480), 0, 0, -5.75));
    parts.push(at(box(12, 0.021, 0.12, 0xb8962a), 0, 0, -6.36));
    for (let i = -4; i <= 4; i++) parts.push(at(box(0.1, 0.012, 3.6, 0x9a9f9c), i * 2.6 + 1.3, 0, -9.3));
    // Van in the car park, dumpster, bollards.
    const van = (x: number, z: number) => {
      parts.push(at(box(1.8, 1.15, 3.6, 0x55606e, 0.12), x, 0.95, z), at(box(1.7, 0.6, 2.5, 0x3d4652, 0.1), x, 1.75, z - 0.4));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(at(cyl(0.33, 0.33, 0.22, 0x14161a, 12), x + sx * 0.82, 0.33, z + sz * 1.15, 0, 0, Math.PI / 2));
      g.physics.staticBox(x, 1, z, 1.8, 2, 3.6);
      g.nav.add({ x, z, w: 1.8, d: 3.6 });
    };
    van(5.2, -9.4);
    parts.push(at(box(2, 1.2, 1.2, [0x1e3527, 0x37604a], 0.05), -7.4, 0.62, -6.6), at(box(2.05, 0.08, 1.25, 0x22382c), -7.4, 1.25, -6.6));
    g.physics.staticBox(-7.4, 0.62, -6.6, 2, 1.24, 1.2);
    g.nav.add({ x: -7.4, z: -6.6, w: 2, d: 1.2 });
    for (const x of [-2.4, 2.4]) {
      parts.push(at(cyl(0.09, 0.09, 0.95, 0xc9a227, 10), x, 0.47, -6.1));
      g.physics.staticBox(x, 0.47, -6.1, 0.18, 0.95, 0.18);
    }
    // Street lights with fake light cones.
    const cones: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[-4.2, -12], [7.6, -12.4]]) {
      parts.push(at(cyl(0.05, 0.08, 5, 0x2a2f36, 8), x, 2.5, z), at(box(0.9, 0.08, 0.2, 0x2a2f36), x + 0.4, 5, z));
      glow.push(at(box(0.5, 0.05, 0.18, 0xffc46b), x + 0.6, 4.94, z));
      cones.push(at(new THREE.ConeGeometry(2.1, 5, 16, 1, true), x + 0.6, 2.45, z));
      const pool = new THREE.CircleGeometry(2.3, 20).rotateX(-Math.PI / 2);
      cones.push(at(pool, x + 0.6, 0.012, z));
    }
    const cone = new THREE.Mesh(
      merge(...cones),
      new THREE.MeshBasicMaterial({ color: 0xffa84a, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    g.scene.add(cone);

    // Far side of the road.
    const far: THREE.BufferGeometry[] = [];
    let x = -30;
    let k = 0;
    while (x < 30) {
      const w = 3 + ((k * 37) % 40) / 10;
      const h = 3 + ((k * 53) % 60) / 10;
      far.push(at(box(w, h, 3, 0x0b1018), x + w / 2, h / 2, -24));
      for (let wx = 0.5; wx < w - 0.5; wx += 0.9)
        for (let wy = 1; wy < h - 0.6; wy += 1.1) if (((wx * 7 + wy * 13 + k * 5) | 0) % 5 === 0) glow.push(at(box(0.4, 0.55, 0.05, k % 2 ? 0x8a6a30 : 0x3a5a6a), x + wx, wy, -22.48));
      x += w + 0.4;
      k++;
    }
    const skyline = new THREE.Mesh(merge(...far), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    g.scene.add(skyline);
    glow.push(at(ball(1.5, 0xe9e4cc), -13, 17, -33));
    const gm = new THREE.Mesh(merge(...glow), matGlow.clone());
    (gm.material as THREE.MeshBasicMaterial).fog = false;
    g.scene.add(gm);

    // Pole sign.
    parts.push(at(cyl(0.1, 0.1, 4.6, 0x3a4148, 8), -4.6, 2.3, -8.6), at(box(2.4, 1.1, 0.24, 0x16282b, 0.05), -4.6, 4.7, -8.6));
    const sign = new Panel(2.2, 0.94, 384, 164);
    sign.draw((c, w, h) => this.logo(c, w, h));
    sign.mesh.material.fog = false;
    sign.mesh.position.set(-4.6, 4.7, -8.46);
    const sign2 = sign.mesh.clone();
    sign2.position.z = -8.74;
    sign2.rotation.y = Math.PI;
    g.scene.add(sign.mesh, sign2);

    // Facade over the door, for anyone who ends up outside.
    const fas = new Panel(4.2, 0.9, 512, 110);
    fas.draw((c, w, h) => this.logo(c, w, h));
    fas.mesh.position.set(0, 2.72, ROOM.z0 - 0.12);
    fas.mesh.rotation.y = Math.PI;
    g.scene.add(fas.mesh);

    const m = new THREE.Mesh(merge(...parts), matProp);
    g.scene.add(m);

    const stars = new Float32Array(420);
    for (let i = 0; i < 140; i++) {
      const a = rand(Math.PI * 2);
      const e = rand(0.15, 1.3);
      stars.set([Math.cos(a) * Math.cos(e) * 38, Math.sin(e) * 38, Math.sin(a) * Math.cos(e) * 38], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(stars, 3));
    g.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xaebfd4, size: 0.13, fog: false })));
  }

  private logo(c: CanvasRenderingContext2D, w: number, h: number) {
    c.fillStyle = '#0f2b2d';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ef6a3d';
    c.fillRect(0, h - 12, w, 12);
    c.font = `${h * 0.62}px Bungee`;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.fillStyle = '#ffe14f';
    c.fillText('1AM MART', w / 2, h * 0.48, w - 20);
    age(c, w, h);
  }

  private furniture() {
    const shelfGeo = () => {
      const { w, d } = GONDOLAS[0];
      return merge(
        at(box(w, 0.2, d, 0x20292e, 0.02), 0, 0.1),
        at(box(w - 0.02, 0.02, d - 0.02, 0xe7e2d2), 0, 0.2),
        at(box(0.04, 1.2, d, [0x1d5f5a, 0x2c8f86]), 0, 0.8),
        ...[0.565, 0.945].flatMap((y) => [
          at(box(w, 0.03, d, 0xe7e2d2), 0, y),
          at(box(0.015, 0.05, d, 0xef6a3d), w / 2, y),
          at(box(0.015, 0.05, d, 0xef6a3d), -w / 2, y),
        ]),
        at(box(0.12, 0.06, d + 0.02, 0xef6a3d, 0.02), 0, 1.42),
      );
    };
    for (const r of GONDOLAS) this.furn.push(new Furn('gondola', r, 1.45, shelfGeo()));
    const arcade = merge(
      at(box(0.62, 1.75, 0.6, [0x2a1346, 0x5b2a86], 0.03), 0, 0.875),
      at(box(0.02, 0.62, 0.5, 0xffffff, 0, uvOf('arcade')), -0.315, 1.25),
      at(box(0.24, 0.06, 0.52, 0x16181d, 0.02), -0.38, 0.88, 0, 0, 0, -0.2),
      at(ball(0.045, 0xe24b4b), -0.4, 0.97, 0.12),
      at(cyl(0.03, 0.03, 0.03, 0x4fe3ff, 8), -0.4, 0.93, -0.1),
      at(cyl(0.03, 0.03, 0.03, 0xffe14f, 8), -0.4, 0.93, -0.19),
    );
    this.furn.push(new Furn('arcade', { x: 5.08, z: -0.3, w: 0.64, d: 0.62 }, 1.75, arcade));
    const atm = merge(
      at(box(0.5, 1.4, 0.55, [0x0f2c52, 0x1b4c8c], 0.04), 0, 0.7),
      at(box(0.02, 0.5, 0.45, 0xffffff, 0, uvOf('atm')), -0.255, 1.05),
      at(box(0.12, 0.05, 0.4, 0x0b1c30), -0.28, 0.74),
    );
    this.furn.push(new Furn('atm', { x: 5.12, z: -1.4, w: 0.52, d: 0.57 }, 1.4, atm));
    const ice = merge(at(box(0.7, 0.95, 1.1, [0x9fb7c4, 0xdcecf4], 0.05), 0, 0.475), at(box(0.02, 0.7, 0.9, 0xffffff, 0, uvOf('ice')), -0.36, 0.5), at(box(0.72, 0.05, 1.12, 0x2a86c9), 0, 0.96));
    this.furn.push(new Furn('ice', { x: 5.02, z: -3.7, w: 0.72, d: 1.12 }, 0.98, ice));
  }

  private lights() {
    this.hemi = new THREE.HemisphereLight(0xcfe6e0, 0x4c4038, 1.5);
    this.sun = new THREE.DirectionalLight(0xfff2d8, 1.7);
    this.sun.position.set(2.2, 9, 3.4);
    this.sun.target.position.set(0, 0, -0.5);
    if (!g.lowPower) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      const cam = this.sun.shadow.camera;
      [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = [-7, 7, 7, -7, 6.4, 14];
      this.sun.shadow.normalBias = 0.03;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.intensity = 0.62;
    }
    g.scene.add(this.hemi, this.sun, this.sun.target);
    g.scene.fog = new THREE.Fog(0x070b12, 7.5, 20);
    g.scene.background = new THREE.Color(0x070b12);
  }

  private posters() {
    // Neon OPEN sign in the window, facing out (so it reads backwards from behind the counter, like real life).
    const neon = new Panel(0.95, 0.42, 256, 113, true);
    neon.draw((c, w, h) => {
      c.font = '62px Bungee';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 5;
      c.shadowColor = '#ff2a55';
      c.shadowBlur = 16;
      c.strokeStyle = '#ffd3dc';
      c.strokeText('OPEN', w / 2, h / 2 + 4);
      c.strokeStyle = '#ff4d70';
      c.lineWidth = 3;
      c.strokeRect(8, 8, w - 16, h - 16);
    });
    this.neonMat = neon.mesh.material;
    this.neonMat.side = THREE.DoubleSide;
    neon.mesh.position.set(-1.6, 1.85, ROOM.z0 + 0.08);
    neon.mesh.rotation.y = Math.PI;
    g.scene.add(neon.mesh);

    this.clock.mesh.position.set(0, 2.63, ROOM.z0 + 0.12);
    g.scene.add(this.clock.mesh);
    this.setClock('10:00 PM');

    const how = new Panel(1.3, 0.92, 640, 452);
    how.draw((c, w, h) => {
      c.fillStyle = '#f6efd9';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ef6a3d';
      c.fillRect(0, 0, w, 74);
      c.fillStyle = '#fff';
      c.font = '40px Bungee';
      c.textBaseline = 'middle';
      c.fillText('HOW TO FOOD', 22, 40);
      const rows: [string, string][] = [
        ['BURGER', 'bun + cooked patty + bun'],
        ['HOT DOG', 'long bun + cooked sausage'],
        ['FRIES', 'potato in the fryer. Magic.'],
        ['DRINKS', 'cup under nozzle, hit button'],
        ['EXTRAS', 'stack on top, or squeeze on'],
        ['DONE?', 'put it on the mat, hit the bell'],
      ];
      rows.forEach(([a, b], i) => {
        const y = 110 + i * 56;
        c.fillStyle = '#1d5f5a';
        c.font = '27px Bungee';
        c.fillText(a, 22, y);
        c.fillStyle = '#1b2328';
        c.font = '600 32px "Barlow Condensed"';
        c.fillText(b, 214, y);
      });
      age(c, w, h);
    });
    how.mesh.position.set(-2.15, 1.85, ROOM.z1 - 0.09);
    how.mesh.rotation.y = Math.PI;
    g.scene.add(how.mesh);

    this.incident.mesh.position.set(1.85, 2.05, ROOM.z1 - 0.09);
    this.incident.mesh.rotation.y = Math.PI;
    g.scene.add(this.incident.mesh);
    this.setIncident(0, 'opening day');

    const fas = new Panel(3.55, 0.28, 830, 65);
    fas.draw((c, w, h) => {
      c.fillStyle = '#ef6a3d';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      c.font = '28px Bungee';
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.fillText('HOT FOOD  \u2022  COLD FOOD  \u2022  WE SEE YOU  \u2022  FOOD', w / 2, h / 2 + 2);
      age(c, w, h);
    });
    const back = fas.mesh.clone();
    fas.mesh.position.set(0, 2.72, 1.365);
    fas.mesh.rotation.y = Math.PI;
    g.scene.add(fas.mesh);
    back.position.set(0, 2.72, 1.435);
    g.scene.add(back);
  }

  setIncident(mins: number, last: string) {
    this.incident.draw((c, w, h) => {
      c.fillStyle = '#1d5f5a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f6efd9';
      c.fillRect(10, 10, w - 20, h - 20);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#1d5f5a';
      c.font = '23px Bungee';
      c.fillText('MINUTES WITHOUT', w / 2, 36);
      c.fillText('AN INCIDENT', w / 2, 62);
      c.fillStyle = '#c3202b';
      c.font = '78px Bungee';
      c.fillText(String(mins), w / 2, 128);
      c.fillStyle = '#333';
      c.font = '28px VT323';
      wrap(c, `last: ${last}`, w - 40).slice(0, 2).forEach((l, i) => c.fillText(l, w / 2, 186 + i * 24));
      age(c, w, h);
    });
  }

  /** Is there a toppled shelf or machine within reach? */
  fallenNear(p: { x: number; z: number }) {
    return this.furn.some((f) => {
      if (f.broken || f.standing()) return false;
      const t = f.ent.body.translation();
      return Math.hypot(t.x - p.x, t.z - p.z) < 2.2;
    });
  }
  setClock(s: string) {
    if (s === this.clockText) return;
    this.clockText = s;
    const wrong = s.startsWith('1:00');
    this.clock.draw((c, w, h) => {
      c.fillStyle = '#0c0f10';
      c.fillRect(0, 0, w, h);
      c.fillStyle = wrong ? '#ff2a3f' : '#ffb43b';
      c.font = '84px VT323';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(s, w / 2, h / 2 + 2);
    });
  }

  /** Cuts the lights in and out for a moment. */
  flicker(secs: number) {
    this.flickUntil = Math.max(this.flickUntil, g.time + secs);
  }

  reset() {
    this.walls.forEach((w) => w.repair());
    this.furn.forEach((f) => f.repair());
    this.door.repair();
    this.power = 1;
    this.lightsOn = true;
    this.creep = 0;
    this.dawn = 0;
    g.nav.dirty = true;
  }

  private cA = new THREE.Color();
  private cB = new THREE.Color();
  update(dt: number) {
    let near = false;
    const pl = g.player.pos;
    if (Math.hypot(pl.x, pl.z - DOOR.z) < 1.8) near = true;
    for (const c of g.cast.active) if (!c.out && Math.hypot(c.pos.x, c.pos.z - DOOR.z) < 1.7) near = true;
    this.door.update(dt, near);
    for (const f of this.furn) f.sync();

    this.powerNow += (this.power - this.powerNow) * damp(9, dt);
    this.creepNow += (this.creep - this.creepNow) * damp(0.9, dt);
    this.switched += ((this.lightsOn ? 1 : 0) - this.switched) * damp(22, dt);
    let k = this.powerNow * this.switched;
    if (g.time < this.flickUntil) {
      k *= Math.sin(g.time * 47) * Math.sin(g.time * 31) > -0.1 ? 1 : 0.12;
      if (Math.random() < 0.1) g.sfx.buzz({ x: 0, y: 2.8, z: 0 });
    }
    const w = this.creepNow;
    FILTH.value = w;
    const d = this.dawn;
    // A little light from nowhere so nothing is ever pure black. The baked lamps do the rest.
    this.hemi.intensity = lerp(0.16, 0.42 - w * 0.16, k) + d * 1.1;
    this.hemi.color.copy(this.cA.setHex(0xcfe6e0)).lerp(this.cB.setHex(0x7fb4a0), w).lerp(this.cB.setHex(0xffc79a), d * 0.6);
    this.sun.intensity = lerp(0.03, 0.45 - w * 0.3, k) + d * 0.9;
    this.sun.color.copy(this.cA.setHex(0xfff2d8)).lerp(this.cB.setHex(0xa8e0b8), w);
    glow[0].setHex(0xfceac0).lerp(this.cB.setHex(0x8fd89a), w * 0.85).multiplyScalar(lerp(0.02, 5.2 - w * 3.5, k));
    glow[1].setHex(0x7fd4ff).multiplyScalar(lerp(0.9, 4.2 + w * 1.6, k));
    glow[2].setHex(0xff2f4e).multiplyScalar(lerp(1.6, 2.2, k) + w * 2.5);
    // The kitchen keeps an emergency light.
    glow[3].setHex(0xffc27a).lerp(this.cB.setHex(k < 0.4 ? 0xff2a1a : 0xc8e08a), Math.max(w, 1 - k)).multiplyScalar(lerp(1.5, 3.4 - w, k));
    this.neonMat.color.setScalar(clamp(k * (Math.sin(g.time * 3.1) > 0.96 ? 0.3 : 1), 0.12, 1));
    this.coolerMat.color.setHex(0xa8dcd6).multiplyScalar(0.22 + k * 0.5);
    for (let i = 0; i < LAMPS.length; i++) {
      // Fourth tube is always on its way out.
      const bad = i === 3 && Math.sin(g.time * 13) * Math.sin(g.time * 5.3) > 0.55 ? 0.25 : 1;
      this.tubes.setColorAt(i, this.cA.setHex(0xf7e9b8).lerp(this.cB.setHex(0xb6f0b8), w * 0.8).multiplyScalar(0.06 + k * bad));
    }
    this.tubes.instanceColor!.needsUpdate = true;
    const sky = this.cA.setHex(0x070b12).lerp(this.cB.setHex(0x12071c), w).lerp(this.cB.setHex(0xd9805a), d * 0.85);
    (g.scene.background as THREE.Color).copy(sky);
    (g.scene.fog as THREE.Fog).color.copy(sky);
    (g.scene.fog as THREE.Fog).far = 20 - w * 5 + d * 18;
  }
}

