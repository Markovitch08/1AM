import * as THREE from 'three';
import { at, ball, box, cyl, merge, paint, torus } from '../core/build';
import { CLOTH, FACE_X, LIMB_X, SHEET, WHITE_UV } from './paint';

export type Hair = 'bald' | 'short' | 'long' | 'bun' | 'cap' | 'beanie' | 'mohawk' | 'curly' | 'fringe' | 'hood' | 'fedora' | 'bob';
export type Outfit = 'tee' | 'scrubs' | 'flannel' | 'polo' | 'shirt' | 'blouse' | 'hoodie' | 'hivis' | 'cardigan' | 'stripes' | 'knit' | 'floral' | 'jersey' | 'suit' | 'rags' | 'bare' | 'doll' | 'sheet';
export interface Look {
  skin: number;
  shirt: number;
  sleeve?: number;
  /** Bare forearms when false. */
  longSleeve?: boolean;
  pants: number;
  shoes?: number;
  hair: Hair;
  hairColor: number;
  /** Overall size, girth, belly, head size, limb length. */
  scale?: number;
  girth?: number;
  belly?: number;
  head?: number;
  limb?: number;
  coat?: number;
  glasses?: boolean;
  moustache?: boolean;
  lipstick?: boolean;
  old?: boolean;
  /** Creature features. */
  face?: 'human' | 'ghoul' | 'ghost' | 'long' | 'gremlin' | 'blank' | 'boss';
  claws?: boolean;
  horns?: boolean;
  ghost?: boolean;
  tie?: number;
  tag?: boolean;
  apron?: number;
  cuff?: number;
  /** What is printed on the shirt, and in what second colour. */
  outfit?: Outfit;
  trim?: number;
  beard?: boolean;
  /** What leaks out of a creature when it cracks. */
  ooze?: number;
}

export type Expr = 'calm' | 'angry' | 'hurt' | 'ko' | 'happy' | 'talk' | 'wrong' | 'shock';

/** Body part order shared by the mesh, the ragdoll and the animation. */
export const P = { TORSO: 0, HEAD: 1, UAL: 2, LAL: 3, UAR: 4, LAR: 5, THL: 6, SHL: 7, THR: 8, SHR: 9 } as const;
export const PARTS = 10;

export interface Dims {
  s: number;
  hip: number;
  torso: number;
  girth: number;
  head: number;
  shoulder: number;
  ua: number;
  la: number;
  th: number;
  sh: number;
  hipX: number;
}
export function dimsOf(l: Look): Dims {
  const s = l.scale ?? 1;
  const limb = l.limb ?? 1;
  const g = l.girth ?? 1;
  const th = 0.4 * s * (limb > 1 ? 1 + (limb - 1) * 0.6 : limb);
  return {
    s,
    hip: th * 2 + 0.04 * s,
    torso: 0.56 * s,
    girth: g,
    head: 0.15 * s * (l.head ?? 1),
    shoulder: 0.2 * s * (0.75 + g * 0.25),
    ua: 0.27 * s * limb,
    la: 0.27 * s * limb,
    th,
    sh: th,
    hipX: 0.095 * s * (0.8 + g * 0.2),
  };
}

/** Part centres in the bind pose: standing, arms down, everything unrotated. */
export function bindCentres(d: Dims): THREE.Vector3[] {
  const neck = d.hip + d.torso;
  const shY = neck - 0.06 * d.s;
  const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  return [
    v(0, d.hip + d.torso / 2),
    v(0, neck + d.head * 0.95),
    v(d.shoulder, shY - d.ua / 2),
    v(d.shoulder, shY - d.ua - d.la / 2),
    v(-d.shoulder, shY - d.ua / 2),
    v(-d.shoulder, shY - d.ua - d.la / 2),
    v(d.hipX, d.hip - d.th / 2),
    v(d.hipX, d.hip - d.th - d.sh / 2),
    v(-d.hipX, d.hip - d.th / 2),
    v(-d.hipX, d.hip - d.th - d.sh / 2),
  ];
}

/** Rigidly bind a geometry to one bone. */
function bind(geo: THREE.BufferGeometry, part: number) {
  const n = geo.attributes.position.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    si[i * 4] = part;
    sw[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
const flatUv = (geo: THREE.BufferGeometry) => {
  const u = geo.attributes.uv;
  for (let i = 0; i < u.count; i++) u.setXY(i, ...WHITE_UV);
  return geo;
};

/** One smooth tube for a whole limb, skinned across the joint so elbows and knees bend instead of hinging. */
function limb(skin: number, x: number, top: number, upper: number, lower: number, r0: number, r1: number, r2: number, a: number, b: number, root: number, legs: boolean, colorAt: (t: number) => number | null) {
  const len = upper + lower;
  const seg = 14;
  const geo = new THREE.CylinderGeometry(1, 1, len, 9, seg, false);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i) / len;
    const split = upper / len;
    const r = t < split ? THREE.MathUtils.lerp(r0, r1, t / split) : THREE.MathUtils.lerp(r1, r2, (t - split) / (1 - split));
    p.setXYZ(i, p.getX(i) * r, p.getY(i), p.getZ(i) * r);
  }
  geo.computeVertexNormals();
  const g2 = paint(geo, 0xffffff, null);
  const pos = g2.attributes.position;
  const uv = g2.attributes.uv;
  const cl = g2.attributes.color;
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    // Colour per triangle for crisp sleeve edges.
    const tm = 0.5 - (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3 / len;
    // Null means skin, which has no weave or seams.
    const cloth = colorAt(tm);
    c.setHex(cloth ?? skin);
    for (let j = i; j < i + 3; j++) {
      cl.setXYZ(j, c.r, c.g, c.b);
      if (cloth === null) uv.setXY(j, ...WHITE_UV);
      else uv.setXY(j, (LIMB_X + 1 + uv.getX(j) * 62) / SHEET.w, (legs ? 0 : 0.5) + 0.015 + Math.min(1, Math.max(0, 0.5 + pos.getY(j) / len)) * 0.47);
    }
  }
  for (let i = 0; i < n; i++) {
    const d = (0.5 - pos.getY(i) / len) * len;
    const k = THREE.MathUtils.smoothstep(d, upper - 0.05, upper + 0.05);
    const rootK = Math.max(0, 0.5 - d / 0.09) * (1 - k);
    si.set([a, b, root, 0], i * 4);
    sw.set([(1 - k) * (1 - rootK), k, (1 - k) * rootK, 0], i * 4);
  }
  g2.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g2.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g2.translate(x, top - len / 2, 0);
}

/** Skull shapes: width, height, depth, how much the lower half narrows, and how far down the jaw hangs. */
const SKULL: Record<NonNullable<Look['face']>, [number, number, number, number, number]> = {
  human: [0.88, 1.06, 0.92, 0.18, 0],
  ghoul: [0.86, 1.12, 0.96, 0.3, 0.2],
  long: [0.74, 1.62, 0.86, 0.34, 0],
  ghost: [0.9, 1.1, 0.92, 0.1, 0],
  gremlin: [1.08, 0.84, 0.94, 0.1, 0],
  blank: [0.84, 1.12, 0.9, 0.26, 0],
  boss: [0.96, 1.02, 0.96, -0.2, 0],
};
function headGeo(l: Look, d: Dims, c: THREE.Vector3) {
  const r = d.head;
  const face = l.face ?? 'human';
  let [wide, tall, deep, chin, jaw] = SKULL[face];
  if (face === 'human') {
    // Broad people have broad jaws, and nobody has quite the same one.
    chin = 0.2 - ((l.girth ?? 1) - 1) * 0.45 + (l.lipstick ? 0.08 : 0) + (l.beard ? -0.06 : 0);
    wide += ((l.girth ?? 1) - 1) * 0.12;
    tall += (((l.shirt >> 5) % 5) - 2) * 0.025;
  }
  const geo = new THREE.SphereGeometry(1, 20, 16);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Pushed toward a rounded box: reads as a character head instead of a ball.
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.74;
    let [x, y, z] = [f(p.getX(i)), f(p.getY(i)), f(p.getZ(i))];
    if (y < 0) {
      x *= 1 + y * chin;
      z *= 1 + y * 0.08;
      if (z > 0) y *= 1 + jaw;
    }
    // Sunken temples and cheeks on anything that has been dead a while.
    if (face === 'ghoul' || face === 'long') x *= 1 - 0.1 * Math.exp(-(((y + 0.25) / 0.3) ** 2));
    p.setXYZ(i, x * r * wide, y * r * tall, z * r * deep);
  }
  geo.computeVertexNormals();
  const g2 = paint(geo, l.skin, null);
  const pos = g2.attributes.position;
  const nor = g2.attributes.normal;
  const uv = g2.attributes.uv;
  const cl = g2.attributes.color;
  const low = r * tall * (1 + jaw);
  for (let i = 0; i < pos.count; i += 3) {
    const nz = (nor.getZ(i) + nor.getZ(i + 1) + nor.getZ(i + 2)) / 3;
    const front = nz > 0.3;
    for (let j = i; j < i + 3; j++) {
      if (front) {
        cl.setXYZ(j, 1, 1, 1);
        const y = pos.getY(j);
        uv.setXY(j, (FACE_X + (pos.getX(j) / (r * wide)) * 23) / SHEET.w, 0.5 + (y > 0 ? y / (r * tall) : y / low) * 0.49);
      } else uv.setXY(j, ...WHITE_UV);
    }
  }
  // Tall skulls grow upward, not down into the collar.
  return bind(g2.translate(c.x, c.y + Math.max(0, tall - 1.12) * r * 0.9, c.z), P.HEAD);
}

function hairGeo(l: Look, d: Dims, c: THREE.Vector3): THREE.BufferGeometry[] {
  const r = d.head;
  const h = l.hairColor;
  const shell = (cut: number, k = 1.07) => {
    const g = new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, cut);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.76;
      p.setXYZ(i, f(p.getX(i)) * r * 0.9 * k, f(p.getY(i)) * r * 1.08 * k, f(p.getZ(i)) * r * 0.94 * k);
    }
    g.computeVertexNormals();
    return paint(g, h);
  };
  const tilt = (g: THREE.BufferGeometry, a: number) => at(g, 0, 0, 0, a);
  const out: THREE.BufferGeometry[] = [];
  switch (l.hair) {
    case 'bald':
      if (l.old) out.push(at(torus(r * 0.86, r * 0.16, h, 16), 0, -r * 0.05, -r * 0.12, Math.PI / 2 + 0.15));
      break;
    case 'short':
      out.push(tilt(shell(1.35), -0.32));
      break;
    case 'fringe':
      out.push(tilt(shell(1.45), -0.22), at(box(r * 1.5, r * 0.34, r * 0.2, h, 0.01), 0, r * 0.55, r * 0.86, 0.15));
      break;
    case 'bob':
      out.push(tilt(shell(1.5), -0.3), at(box(r * 2, r * 1.35, r * 1.2, h, r * 0.3), 0, -r * 0.05, -r * 0.42));
      break;
    case 'long':
      out.push(tilt(shell(1.45), -0.3), at(box(r * 1.95, r * 2.5, r * 0.75, h, r * 0.3), 0, -r * 0.55, -r * 0.65));
      break;
    case 'bun':
      out.push(tilt(shell(1.4), -0.35), at(ball(r * 0.46, h), 0, r * 1.05, -r * 0.5));
      break;
    case 'curly':
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4;
        const y = 0.15 + (i / 16) * 0.95;
        const k = Math.sqrt(Math.max(0, 1.15 - y * y));
        if (Math.sin(a) * k > 0.55 && y < 0.6) continue;
        out.push(at(ball(r * 0.36, h, 1, 1, 1, 7), Math.cos(a) * k * r * 0.88, y * r, Math.sin(a) * k * r * 0.88 - r * 0.08));
      }
      break;
    case 'mohawk':
      for (let i = 0; i < 6; i++) out.push(at(box(r * 0.2, r * 0.75, r * 0.34, h, 0.01), 0, r * (1.15 - Math.abs(i - 2) * 0.1), r * (0.65 - i * 0.3), 0.25 - i * 0.28));
      break;
    case 'cap':
      out.push(tilt(shell(1.35, 1.1), -0.12), at(box(r * 1.5, r * 0.1, r * 0.95, h, 0.008), 0, r * 0.42, r * 1.2, 0.12), at(ball(r * 0.1, h), 0, r * 1.2, 0));
      break;
    case 'beanie':
      out.push(tilt(shell(1.38, 1.13), -0.15), at(torus(r * 0.93, r * 0.14, h, 16), 0, r * 0.34, 0, Math.PI / 2 - 0.12));
      break;
    case 'hood':
      out.push(tilt(shell(1.75, 1.2), -0.62), at(torus(r * 0.98, r * 0.17, h, 16), 0, r * 0.05, r * 0.32, 0.15));
      break;
    case 'fedora':
      out.push(at(cyl(r * 0.72, r * 0.9, r * 0.75, h, 14), 0, r * 1.08, -r * 0.05), at(cyl(r * 1.5, r * 1.5, r * 0.07, h, 18), 0, r * 0.74, 0), at(cyl(r * 0.93, r * 0.93, r * 0.16, 0x14161a, 14), 0, r * 0.84, -r * 0.03));
      break;
  }
  if (l.horns)
    for (const s of [-1, 1]) {
      // Out, round and up.
      out.push(at(paint(new THREE.CylinderGeometry(r * 0.2, r * 0.27, r * 0.5, 8), 0x4a3c30), s * r * 0.95, r * 0.78, 0, 0, 0, s * -1.15));
      out.push(at(paint(new THREE.CylinderGeometry(r * 0.13, r * 0.2, r * 0.5, 8), 0x8a7a5c), s * r * 1.3, r * 1.08, 0, 0, 0, s * -0.45));
      out.push(at(paint(new THREE.ConeGeometry(r * 0.13, r * 0.6, 8), 0xe8dcb8), s * r * 1.32, r * 1.55, 0, 0, 0, s * 0.3));
    }
  if (l.glasses) {
    for (const s of [-1, 1]) out.push(at(torus(r * 0.27, r * 0.035, 0x17191c, 12), s * r * 0.36, r * 0.12, r * 0.95));
    out.push(at(box(r * 0.2, r * 0.05, r * 0.05, 0x17191c), 0, r * 0.14, r * 0.97));
  }
  // Nose and ears.
  if (!l.face || l.face === 'human' || l.face === 'boss') {
    out.push(at(ball(r * 0.16, l.skin, 0.85, l.old ? 1.35 : 1.1, 1, 8), 0, -r * 0.1, r * 0.93));
    for (const s of [-1, 1]) out.push(at(ball(r * 0.19, l.skin, 0.5, 1, 0.8, 8), s * r * 0.9, 0, 0));
    if (l.beard) out.push(at(box(r * 1.35, r * 0.62, r * 0.5, l.old ? 0xe6e2da : h, r * 0.16), 0, -r * 0.98, r * 0.5, 0.2));
  } else if (l.face === 'gremlin') {
    for (const s of [-1, 1]) {
      out.push(at(paint(new THREE.ConeGeometry(r * 0.34, r * 1.45, 7).scale(1, 1, 0.45), l.skin), s * r * 1.5, r * 0.3, -r * 0.1, 0, 0, s * -1.2));
      out.push(at(paint(new THREE.ConeGeometry(r * 0.2, r * 1.05, 5).scale(1, 1, 0.45), 0xc98a6a), s * r * 1.46, r * 0.3, -r * 0.03, 0, 0, s * -1.2));
    }
    out.push(at(paint(new THREE.ConeGeometry(r * 0.16, r * 0.55, 6), l.skin), 0, -r * 0.12, r * 1.1, 1.75));
  } else if (l.face === 'ghoul') {
    // A few hairs it is very proud of.
    for (let i = 0; i < 7; i++) out.push(at(box(r * 0.05, r * 0.75, r * 0.03, h), Math.sin(i * 2.3) * r * 0.5, r * 0.95, -r * 0.25 + Math.cos(i * 3.1) * r * 0.3, -0.5 - (i % 3) * 0.4, 0, Math.sin(i * 5) * 0.9));
    for (const s of [-1, 1]) out.push(at(ball(r * 0.17, l.skin, 0.45, s < 0 ? 0.6 : 1.3, 0.8, 6), s * r * 0.84, r * 0.02, -r * 0.05));
  }
  return out.map((g) => bind(flatUv(g.translate(c.x, c.y, c.z)), P.HEAD));
}

/** A left hand hanging down: palm facing in, four curled fingers and a thumb. The other side is mirrored. */
function handGeo(l: Look, s: number, k: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const f = l.face ?? 'human';
  const reach = f === 'long' ? 2.5 : f === 'ghoul' ? 1.35 : f === 'gremlin' ? 1.5 : 1;
  const curl = f === 'long' ? 0.25 : l.claws ? 0.5 : 0.95;
  const w = f === 'boss' ? 1.3 : 1.08;
  const skin = l.skin;
  out.push(at(box(0.046 * k * w, 0.075 * s, 0.084 * k * w, skin, 0.014 * s), 0, 0.008 * s, 0));
  for (let i = 0; i < 4; i++) {
    const z = (1.5 - i) * 0.0205 * k * w;
    const len = 0.034 * s * reach * [0.92, 1.05, 1, 0.78][i];
    const t = 0.0175 * k * w * (reach > 2 ? 0.75 : 1);
    const y0 = -0.026 * s;
    // First joint, then the rest bent in toward the palm.
    out.push(at(at(box(t, len, t, skin), 0, -len / 2), 0.004 * s, y0, z, 0, 0, -curl * 0.35));
    const jx = 0.004 * s - Math.sin(curl * 0.35) * len;
    const jy = y0 - Math.cos(curl * 0.35) * len;
    const a = -curl * 1.35;
    out.push(at(at(box(t * 0.92, len, t * 0.92, skin), 0, -len / 2), jx, jy, z, 0, 0, a));
    if (l.claws) out.push(at(at(paint(new THREE.ConeGeometry(t * 0.55, 0.05 * s, 5).scale(1, -1, 1), f === 'long' ? 0x1a1416 : 0xe9e2c8), 0, -len - 0.022 * s), jx, jy, z, 0, 0, a));
  }
  out.push(at(at(box(0.02 * k * w, 0.052 * s * Math.min(1.5, reach), 0.022 * k * w, skin), 0, -0.02 * s), -0.012 * s, 0.018 * s, 0.045 * k * w, -0.55, 0, -0.35));
  return out;
}

export function buildBody(l: Look): { geo: THREE.BufferGeometry; dims: Dims; centres: THREE.Vector3[] } {
  const d = dimsOf(l);
  const c = bindCentres(d);
  const s = d.s;
  const g = d.girth;
  const parts: THREE.BufferGeometry[] = [];
  const shirt = l.shirt;
  const belly = l.belly ?? 0;

  // Torso: a lathe squashed front to back, belly pushed forward.
  const prof: [number, number][] = l.face === 'ghoul' || l.face === 'long'
    ? [[0, -0.03], [0.12, -0.02], [0.128, 0.06], [0.108, 0.16], [0.135, 0.27], [0.172, 0.38], [0.178, 0.45], [0.13, 0.525], [0.05, 0.56], [0.044, 0.62]]
    : [[0, -0.03], [0.13, -0.02], [0.152, 0.05], [0.146, 0.15], [0.15, 0.24], [0.168, 0.34], [0.178, 0.44], [0.135, 0.525], [0.06, 0.56], [0.055, 0.6]];
  const lathe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x * s * g, y * s)), 16);
  const lp = lathe.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const y = lp.getY(i) / s;
    const b = belly * Math.exp(-(((y - 0.16) / 0.13) ** 2));
    const z = lp.getZ(i);
    lp.setXYZ(i, lp.getX(i) * (1.12 + b * 0.35), lp.getY(i), z * 0.78 + Math.max(0, z / (0.15 * s * g)) * b * 0.13 * s);
  }
  lathe.computeVertexNormals();
  const torso = paint(lathe, 0xffffff, null);
  const tp = torso.attributes.position;
  const tc = torso.attributes.color;
  const tu = torso.attributes.uv;
  const cc = new THREE.Color();
  for (let i = 0; i < tp.count; i += 3) {
    const y = (tp.getY(i) + tp.getY(i + 1) + tp.getY(i + 2)) / 3 / s;
    const plain = y < -0.005 ? l.pants : y > 0.545 ? l.skin : null;
    // The seam of the lathe is at the front, so slide the sheet half way round.
    const turn = (tu.getX(i) + tu.getX(i + 1) + tu.getX(i + 2)) / 3 >= 0.5 ? -0.5 : 0.5;
    for (let j = i; j < i + 3; j++) {
      if (plain !== null) {
        cc.setHex(plain);
        tc.setXYZ(j, cc.r, cc.g, cc.b);
        tu.setXY(j, ...WHITE_UV);
      } else tu.setXY(j, (CLOTH.x + 0.5 + (tu.getX(j) + turn) * (CLOTH.w - 1)) / SHEET.w, Math.min(0.99, Math.max(0.01, (tp.getY(j) / s + 0.02) / 0.575)));
    }
  }
  parts.push(bind(torso.translate(0, d.hip, 0), P.TORSO));
  const onTorso = (geo: THREE.BufferGeometry) => parts.push(bind(flatUv(geo), P.TORSO));
  const chest = 0.135 * s * g;
  if (l.coat !== undefined) {
    // Long coat: a flared skirt and lapels.
    onTorso(at(paint(new THREE.CylinderGeometry(0.17 * s * g, 0.25 * s * g, 0.62 * s, 14, 1, true).scale(1.1, 1, 0.85), l.coat), 0, d.hip - 0.24 * s, 0));
    onTorso(at(paint(new THREE.CylinderGeometry(0.19 * s * g, 0.185 * s * g, 0.46 * s, 14, 1, true).scale(1.12, 1, 0.86), l.coat), 0, d.hip + 0.27 * s, 0));
    for (const k of [-1, 1]) onTorso(at(box(0.06 * s, 0.2 * s, 0.02 * s, l.coat, 0.004), k * 0.055 * s, d.hip + 0.42 * s, chest + 0.035 * s, -0.12, 0, k * 0.35));
  }
  if (l.coat !== undefined) {
    // Collar turned up, belt, buttons.
    onTorso(at(paint(new THREE.CylinderGeometry(0.105 * s, 0.085 * s, 0.09 * s, 12, 1, true, 0.7, Math.PI * 2 - 1.4), l.coat), 0, d.hip + 0.56 * s, 0));
    onTorso(at(paint(new THREE.TorusGeometry(0.172 * s * g, 0.016 * s, 5, 16).scale(1.14, 0.9, 1.6), 0x2c2320), 0, d.hip + 0.1 * s, 0, Math.PI / 2));
    for (const y of [0.18, 0.28]) for (const q of [-1, 1]) onTorso(at(cyl(0.011 * s, 0.011 * s, 0.012 * s, 0x2c2320, 6), q * 0.045 * s, d.hip + y * s, chest + (0.045 + belly * 0.08) * s, Math.PI / 2));
  }
  if (l.outfit === 'hoodie') onTorso(at(paint(new THREE.TorusGeometry(0.092 * s, 0.036 * s, 6, 12).scale(1, 1.15, 1), shirt), 0, d.hip + 0.535 * s, -0.028 * s, Math.PI / 2 - 0.35));
  if (l.outfit === 'polo' || l.outfit === 'shirt' || l.outfit === 'flannel') onTorso(at(paint(new THREE.CylinderGeometry(0.076 * s, 0.094 * s, 0.045 * s, 12, 1, true), l.outfit === 'polo' ? (l.trim ?? shirt) : shirt), 0, d.hip + 0.545 * s, 0));
  if (l.face === 'ghoul') {
    // A bad back, and a shirt that has given up at the hem.
    onTorso(at(ball(0.1 * s, l.skin, 1.25, 0.9, 0.75, 9), 0.02 * s, d.hip + 0.47 * s, -0.09 * s));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      onTorso(at(paint(new THREE.ConeGeometry(0.045 * s, (0.1 + (i % 3) * 0.045) * s, 3).scale(1, -1, 0.25), shirt), Math.sin(a) * 0.145 * s, d.hip - 0.04 * s, Math.cos(a) * 0.105 * s, 0, a));
    }
  }
  if (l.face === 'gremlin' && !l.coat) for (let i = 0; i < 4; i++) onTorso(at(paint(new THREE.ConeGeometry(0.03 * s, 0.11 * s, 4), 0x4f6e2a), 0, d.hip + (0.14 + i * 0.12) * s, -0.13 * s, -1.9));
  if (l.face === 'boss') {
    for (const k of [-1, 1]) onTorso(at(box(0.17 * s, 0.075 * s, 0.2 * s, l.coat ?? shirt, 0.03 * s), k * 0.2 * s, d.hip + 0.52 * s, 0, 0, 0, k * -0.18));
    onTorso(at(paint(new THREE.TorusGeometry(0.095 * s, 0.009 * s, 5, 16).scale(1, 1.5, 1), 0xf2c230), 0, d.hip + 0.43 * s, chest + 0.03 * s, -0.25));
    onTorso(at(paint(new THREE.CylinderGeometry(0.012 * s, 0.03 * s, 0.4 * s, 6), l.skin), 0, d.hip - 0.12 * s, -0.24 * s, 0.7));
    onTorso(at(paint(new THREE.ConeGeometry(0.05 * s, 0.09 * s, 4), 0x2a1210), 0, d.hip - 0.28 * s, -0.38 * s, 0.7 + Math.PI));
  }
  if (l.tie !== undefined) {
    const out = chest + (l.coat !== undefined ? 0.03 : 0.012) * s;
    const drop = l.face === 'long' ? 0.4 : 0.24;
    onTorso(at(box(0.034 * s, 0.032 * s, 0.024 * s, l.tie, 0.004), 0, d.hip + 0.515 * s, out - 0.035 * s, -0.5));
    onTorso(at(paint(new THREE.CylinderGeometry(0.014 * s, 0.032 * s, drop * s, 4).scale(1, 1, 0.3), l.tie), 0, d.hip + (0.5 - drop / 2) * s, out, -0.08, Math.PI / 4));
  }
  if (l.apron !== undefined) onTorso(at(box(0.24 * s, 0.4 * s, 0.02 * s, l.apron, 0.006), 0, d.hip + 0.17 * s, chest + (belly * 0.11 + 0.012) * s));
  if (l.tag) onTorso(at(box(0.075 * s, 0.035 * s, 0.012 * s, 0xffffff, 0.003), 0.085 * s, d.hip + 0.43 * s, chest + 0.015 * s, -0.1, 0.2));

  parts.push(headGeo(l, d, c[P.HEAD]), ...hairGeo(l, d, c[P.HEAD]));

  // Arms.
  const sleeve = l.sleeve ?? l.coat ?? shirt;
  const shY = d.hip + d.torso - 0.06 * s;
  const k = Math.sqrt(g) * s * (l.limb && l.limb > 1.2 ? 0.8 : 1);
  const rags = l.outfit === 'rags';
  for (const [sx, a, b] of [[1, P.UAL, P.LAL], [-1, P.UAR, P.LAR]] as const) {
    const x = sx * d.shoulder;
    // Ragged sleeves gave out at different points.
    const cuff = l.longSleeve ? 0.93 : rags ? (sx > 0 ? 0.52 : 0.3) : 0.42;
    parts.push(bind(flatUv(at(ball(0.062 * k, sleeve), x, shY, 0)), a));
    parts.push(limb(l.skin, x, shY, d.ua, d.la - 0.05 * s, 0.058 * k, 0.046 * k, 0.034 * k, a, b, P.TORSO, false, (t) => (t < cuff - 0.05 ? sleeve : t < cuff ? (rags ? sleeve : (l.cuff ?? sleeve)) : null)));
    if (l.longSleeve && !l.ghost) parts.push(bind(flatUv(at(cyl(0.041 * k, 0.043 * k, 0.03 * s, l.outfit === 'suit' ? 0xefeae0 : sleeve, 9), x, shY - d.ua - d.la + 0.085 * s, 0)), b));
    if (rags) for (let i = 0; i < 4; i++) parts.push(bind(flatUv(at(paint(new THREE.ConeGeometry(0.03 * s, 0.1 * s, 3).scale(1, -1, 0.25), sleeve), x + Math.sin(i * 1.57) * 0.045 * k, shY - (d.ua + d.la) * cuff - 0.03 * s, Math.cos(i * 1.57) * 0.045 * k, 0, i * 1.57)), a));
    for (const h of handGeo(l, s, k)) parts.push(bind(flatUv(at(h.scale(sx, 1, 1), x, shY - d.ua - d.la + 0.035 * s, 0)), b));
  }

  // Legs, or a tattered hem for ghosts.
  if (l.ghost) {
    const hem = paint(new THREE.CylinderGeometry(0.15 * s * g, 0.27 * s, 0.95 * s, 14, 5, true), shirt);
    const hp = hem.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      if (hp.getY(i) < -0.4 * s) hp.setY(i, hp.getY(i) + Math.sin(Math.atan2(hp.getZ(i), hp.getX(i)) * 7) * 0.08 * s);
    }
    onTorso(at(hem, 0, d.hip - 0.44 * s, 0));
  } else if (l.face === 'gremlin' && !l.coat) {
    for (const [sx, a, b] of [[1, P.THL, P.SHL], [-1, P.THR, P.SHR]] as const) {
      const x = sx * d.hipX;
      parts.push(limb(l.skin, x, d.hip + 0.03 * s, d.th + 0.03 * s, d.sh - 0.03 * s, 0.09 * k, 0.05 * k, 0.04 * k, a, b, P.TORSO, true, (t) => (t < 0.4 ? l.pants : null)));
      // Feet it has not grown into.
      parts.push(bind(flatUv(at(box(0.12 * k, 0.05 * s, 0.26 * s, l.skin, 0.02 * s), x, 0.03 * s, 0.07 * s)), b));
      for (const q of [-1, 0, 1]) parts.push(bind(flatUv(at(paint(new THREE.ConeGeometry(0.018 * s, 0.07 * s, 5), 0xe9e2c8), x + q * 0.036 * k, 0.03 * s, 0.22 * s, Math.PI / 2)), b));
    }
  } else {
    const shoe = l.shoes ?? 0x23272b;
    for (const [sx, a, b] of [[1, P.THL, P.SHL], [-1, P.THR, P.SHR]] as const) {
      const x = sx * d.hipX;
      const torn = rags ? (sx > 0 ? 0.66 : 0.86) : 2;
      parts.push(limb(l.skin, x, d.hip + 0.03 * s, d.th + 0.03 * s, d.sh - 0.03 * s, 0.082 * k, 0.062 * k, 0.05 * k, a, b, P.TORSO, true, (t) => (t < torn ? l.pants : null)));
      if (rags && sx > 0) {
        // Lost a shoe on the way out of the ground.
        parts.push(bind(flatUv(at(box(0.085 * k, 0.05 * s, 0.2 * s, l.skin, 0.02 * s), x, 0.03 * s, 0.04 * s)), b));
        for (const q of [-1, 0, 1]) parts.push(bind(flatUv(at(ball(0.017 * s, l.skin, 1, 0.8, 1.3, 6), x + q * 0.027 * k, 0.022 * s, 0.145 * s)), b));
        continue;
      }
      parts.push(bind(flatUv(at(box(0.096 * k, 0.062 * s, 0.215 * s, shoe, 0.022 * s), x, 0.05 * s, 0.045 * s)), b));
      parts.push(bind(flatUv(at(box(0.104 * k, 0.022 * s, 0.232 * s, l.outfit === 'suit' ? 0x0c0d10 : 0xe4dfd0, 0.006), x, 0.012 * s, 0.045 * s)), b));
      parts.push(bind(flatUv(at(cyl(0.056 * k, 0.058 * k, 0.03 * s, l.pants, 9), x, 0.095 * s, 0)), b));
    }
  }
  return { geo: merge(...parts), dims: d, centres: c };
}
