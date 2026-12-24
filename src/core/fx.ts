import * as THREE from 'three';
import { lit } from '../world/light';
import { g } from './ctx';
import { GROUPS, L, RAPIER, type Ent } from './physics';
import { clamp, rand, type V3 } from './util';

const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const c = new THREE.Color();
const n = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

type PKind = 'goo' | 'spark' | 'smoke' | 'drop' | 'dust';
interface Particle {
  life: number;
  max: number;
  size: number;
  grow: number;
  grav: number;
  drag: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  splat: boolean;
  color: THREE.Color;
}
interface Chunk {
  ent: Ent | null;
  col: RAPIER.Collider | null;
  size: THREE.Vector3;
  life: number;
}

const PARTS = 220;
const DECALS = 90;
const CHUNKS = 130;
const BLOBS = 40;

/** Pooled effects: particles, goo splats, physical debris and blob shadows. One draw call each. */
export class Fx {
  private parts: Particle[] = [];
  private pMesh: THREE.InstancedMesh;
  private pi = 0;
  private dMesh: THREE.InstancedMesh;
  private di = 0;
  private chunks: Chunk[] = [];
  private cMesh: THREE.InstancedMesh;
  private ci = 0;
  private bMesh: THREE.InstancedMesh;
  private bi = 0;
  slowmo = 0;

  constructor() {
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, cnt: number) => {
      const x = new THREE.InstancedMesh(geo, mat, cnt);
      x.frustumCulled = false;
      x.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < cnt; i++) {
        x.setMatrixAt(i, HIDE);
        x.setColorAt(i, c.setHex(0xffffff));
      }
      g.scene.add(x);
      return x;
    };
    this.pMesh = inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), PARTS);
    this.dMesh = inst(
      new THREE.CircleGeometry(1, 9),
      lit(new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })),
      DECALS,
    );
    this.cMesh = inst(new THREE.BoxGeometry(1, 1, 1), lit(new THREE.MeshLambertMaterial()), CHUNKS);
    this.cMesh.castShadow = true;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.55)');
    gr.addColorStop(0.6, 'rgba(0,0,0,.3)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    this.bMesh = inst(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
      BLOBS,
    );
    this.bMesh.renderOrder = 1;
    this.dMesh.renderOrder = 1;
    for (let i = 0; i < PARTS; i++)
      this.parts.push({ life: 0, max: 1, size: 0, grow: 0, grav: 0, drag: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), splat: false, color: new THREE.Color() });
    for (let i = 0; i < CHUNKS; i++) this.chunks.push({ ent: null, col: null, size: new THREE.Vector3(), life: 0 });
  }

  emit(kind: PKind, at: V3, count: number, color: number, speed = 2, dir?: V3) {
    for (let i = 0; i < count; i++) {
      const o = this.parts[(this.pi = (this.pi + 1) % PARTS)];
      o.p.set(at.x + rand(-0.03, 0.03), at.y + rand(-0.03, 0.03), at.z + rand(-0.03, 0.03));
      o.v.randomDirection().multiplyScalar(speed * rand(0.35, 1));
      if (dir) o.v.add(n.set(dir.x, dir.y, dir.z).multiplyScalar(speed));
      o.color.setHex(color).multiplyScalar(rand(0.8, 1.15));
      o.splat = kind === 'goo';
      o.drag = 0.6;
      o.grow = -1;
      o.grav = 9;
      if (kind === 'goo') [o.max, o.size] = [1.4, rand(0.015, 0.045)];
      else if (kind === 'spark') [o.max, o.size, o.grav] = [rand(0.18, 0.4), rand(0.008, 0.02), 4];
      else if (kind === 'drop') [o.max, o.size] = [0.5, 0.012];
      else if (kind === 'dust') [o.max, o.size, o.grav, o.drag, o.grow] = [rand(0.5, 1), rand(0.03, 0.08), 0.5, 4, 1.2];
      else {
        [o.max, o.size, o.grav, o.drag, o.grow] = [rand(0.7, 1.3), rand(0.03, 0.06), -0.7, 2.5, 1.4];
      }
      o.life = o.max;
    }
  }

  splat(at: V3, normal: V3, color: number, r: number) {
    const i = (this.di = (this.di + 1) % DECALS);
    q.setFromUnitVectors(Z, n.set(normal.x, normal.y, normal.z).normalize());
    p.set(at.x, at.y, at.z).addScaledVector(n, 0.004 + (i % 20) * 0.0003);
    this.dMesh.setMatrixAt(i, m.compose(p, q, s.set(r * rand(0.8, 1.3), r * rand(0.7, 1.1), 1)));
    this.dMesh.setColorAt(i, c.setHex(color));
    this.dMesh.instanceMatrix.needsUpdate = true;
    this.dMesh.instanceColor!.needsUpdate = true;
  }

  /** A physical lump of wall, shelf or glass. The oldest lump is recycled when the pool runs out. */
  chunk(at: V3, size: V3, color: number, vel: V3, rot?: THREE.Quaternion, life = 14) {
    const i = (this.ci = (this.ci + 1) % CHUNKS);
    const k = this.chunks[i];
    if (k.ent) g.physics.remove(k.ent);
    const body = g.physics.body('dynamic', at, rot ?? q.random());
    k.ent = g.physics.ent('debris', body, k);
    k.col = g.physics.collider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2), k.ent, { groups: GROUPS.debris, density: 130, friction: 0.8 });
    body.setLinvel(vel, true);
    body.setAngvel({ x: rand(-7, 7), y: rand(-7, 7), z: rand(-7, 7) }, true);
    k.size.set(size.x, size.y, size.z);
    k.life = life + rand(4);
    this.cMesh.setColorAt(i, c.setHex(color).multiplyScalar(rand(0.85, 1.1)));
    this.cMesh.instanceColor!.needsUpdate = true;
  }

  /** Radial shove on everything loose nearby. */
  blast(at: V3, radius: number, power: number) {
    g.sfx.boom(at);
    this.emit('smoke', at, 16, 0x555555, 2.4);
    this.emit('spark', at, 24, 0xffb340, 6);
    const seen = new Set<Ent>();
    g.physics.overlap(at, radius, GROUPS.rayAll, (e) => {
      if (seen.has(e)) return;
      seen.add(e);
      if (e.type === 'static' || e.type === 'hand') return;
      const t = e.body.translation();
      n.set(t.x - at.x, t.y - at.y + 0.3, t.z - at.z);
      const d = n.length();
      n.normalize();
      const k = power * (1 - clamp(d / radius, 0, 0.85));
      if (e.type === 'char') e.ref.hit(e.part, k * 5, n, k, 'blast');
      else if (e.type === 'panel') {
        if (k > 2.4) e.ref.smash(n.clone().multiplyScalar(k * 0.6));
      } else {
        if (e.type === 'item') e.ref.wake();
        if (e.type === 'furn') return e.ref.loosen(n.multiplyScalar(k * 1.6));
        e.body.applyImpulse(n.multiplyScalar(e.body.mass() * k), true);
      }
    });
  }

  private blobs: { x: number; y: number; z: number; r: number }[] = [];
  /** Queue a soft shadow under something for this frame. */
  shadow(at: V3, r: number) {
    if (this.blobs.length < BLOBS && at.y < 2.4) this.blobs.push({ x: at.x, y: at.y, z: at.z, r });
  }

  clear() {
    this.chunks.forEach((k, i) => {
      if (k.ent) g.physics.remove(k.ent);
      k.ent = null;
      this.cMesh.setMatrixAt(i, HIDE);
    });
    for (let i = 0; i < DECALS; i++) this.dMesh.setMatrixAt(i, HIDE);
    this.cMesh.instanceMatrix.needsUpdate = this.dMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number) {
    let any = false;
    this.parts.forEach((o, i) => {
      if (o.life <= 0) return;
      any = true;
      o.life -= dt;
      o.v.y -= o.grav * dt;
      o.v.multiplyScalar(Math.max(0, 1 - o.drag * dt));
      const y0 = o.p.y;
      o.p.addScaledVector(o.v, dt);
      if (o.p.y < 0.01 && y0 >= 0.01 && o.grav > 1) {
        if (o.splat && Math.random() < 0.6) this.splat({ x: o.p.x, y: 0, z: o.p.z }, { x: 0, y: 1, z: 0 }, o.color.getHex(), o.size * rand(1.6, 4));
        o.life = 0;
      }
      const t = o.life / o.max;
      const r = o.life <= 0 ? 0 : o.grow > 0 ? o.size * (1 + (1 - t) * o.grow) * Math.min(1, t * 3) : o.size * Math.min(1, t * 2);
      this.pMesh.setMatrixAt(i, m.makeScale(r, r, r).setPosition(o.p));
      this.pMesh.setColorAt(i, o.color);
    });
    this.pMesh.visible = any;
    if (any) this.pMesh.instanceMatrix.needsUpdate = this.pMesh.instanceColor!.needsUpdate = true;

    let moved = false;
    this.chunks.forEach((k, i) => {
      if (!k.ent) return;
      k.life -= dt;
      if (k.life <= 0) {
        g.physics.remove(k.ent);
        k.ent = null;
        this.cMesh.setMatrixAt(i, HIDE);
        moved = true;
        return;
      }
      if (k.ent.body.isSleeping() && k.life > 0.6) return;
      const f = Math.min(1, k.life * 1.7);
      p.copy(k.ent.body.translation() as THREE.Vector3);
      q.copy(k.ent.body.rotation() as THREE.Quaternion);
      this.cMesh.setMatrixAt(i, m.compose(p, q, s.copy(k.size).multiplyScalar(f)));
      moved = true;
    });
    if (moved) this.cMesh.instanceMatrix.needsUpdate = true;
  }

  flushShadows() {
    for (let i = 0; i < BLOBS; i++) {
      const b = this.blobs[i];
      if (!b) {
        if (i >= this.bi) break;
        this.bMesh.setMatrixAt(i, HIDE);
        continue;
      }
      const hit = g.physics.cast(b, { x: 0, y: -1, z: 0 }, 2.5, ((0xffff << 16) | L.STATIC) >>> 0);
      const y = b.y - (hit ? hit.t : b.y);
      const r = b.r * (1 + (b.y - y) * 0.25);
      this.bMesh.setMatrixAt(i, m.makeScale(r, 1, r).setPosition(b.x, y + 0.006, b.z));
    }
    this.bi = this.blobs.length;
    this.bMesh.instanceMatrix.needsUpdate = true;
    this.blobs.length = 0;
  }
}
