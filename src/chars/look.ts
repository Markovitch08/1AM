import * as THREE from 'three';
import { at, ball, box, cyl, merge, paint, torus } from '../core/build';

export type Hair = 'bald' | 'short' | 'long' | 'bun' | 'cap' | 'beanie' | 'mohawk' | 'curly' | 'fringe' | 'hood' | 'fedora' | 'bob';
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
}

export type Expr = 'calm' | 'angry' | 'hurt' | 'ko' | 'happy' | 'talk' | 'wrong';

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

const WHITE_UV: [number, number] = [0.875, 0.5];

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
function limb(x: number, top: number, upper: number, lower: number, r0: number, r1: number, r2: number, a: number, b: number, root: number, colorAt: (t: number) => number) {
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
  const g2 = paint(geo, 0xffffff);
  const pos = g2.attributes.position;
  const cl = g2.attributes.color;
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    // Colour per triangle for crisp sleeve edges.
    const tm = 0.5 - (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3 / len;
    c.setHex(colorAt(tm));
    for (let j = i; j < i + 3; j++) cl.setXYZ(j, c.r, c.g, c.b);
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
  g2.translate(x, top - len / 2, 0);
  return flatUv(g2);
}

function headGeo(l: Look, d: Dims, c: THREE.Vector3) {
  const r = d.head;
  const long = l.face === 'long' || l.face === 'ghoul' ? 1.18 : 1.06;
  const geo = new THREE.SphereGeometry(1, 20, 16);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Pushed toward a rounded box: reads as a character head instead of a ball.
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.74;
    let [x, y, z] = [f(p.getX(i)), f(p.getY(i)), f(p.getZ(i))];
    if (y < 0) {
      x *= 1 + y * 0.18;
      z *= 1 + y * 0.08;
    }
    p.setXYZ(i, x * r * 0.88, y * r * long, z * r * 0.92);
  }
  geo.computeVertexNormals();
  const g2 = paint(geo, l.skin, null);
  const pos = g2.attributes.position;
  const nor = g2.attributes.normal;
  const uv = g2.attributes.uv;
  const cl = g2.attributes.color;
  for (let i = 0; i < pos.count; i += 3) {
    const nz = (nor.getZ(i) + nor.getZ(i + 1) + nor.getZ(i + 2)) / 3;
    const front = nz > 0.3;
    for (let j = i; j < i + 3; j++) {
      if (front) {
        cl.setXYZ(j, 1, 1, 1);
        uv.setXY(j, 0.375 + (pos.getX(j) / (r * 0.88)) * 0.36, 0.5 + (pos.getY(j) / (r * long)) * 0.49);
      } else uv.setXY(j, ...WHITE_UV);
    }
  }
  return bind(g2.translate(c.x, c.y, c.z), P.HEAD);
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
  if (l.horns) for (const s of [-1, 1]) out.push(at(paint(new THREE.ConeGeometry(r * 0.2, r * 0.85, 7), 0xd8ceb0), s * r * 0.62, r * 1.2, 0, 0, 0, s * -0.45));
  if (l.glasses) {
    for (const s of [-1, 1]) out.push(at(torus(r * 0.27, r * 0.035, 0x17191c, 12), s * r * 0.36, r * 0.12, r * 0.95));
    out.push(at(box(r * 0.2, r * 0.05, r * 0.05, 0x17191c), 0, r * 0.14, r * 0.97));
  }
  // Nose and ears.
  if (!l.face || l.face === 'human' || l.face === 'boss') {
    out.push(at(ball(r * 0.16, l.skin, 0.85, l.old ? 1.35 : 1.1, 1, 8), 0, -r * 0.1, r * 0.93));
    for (const s of [-1, 1]) out.push(at(ball(r * 0.19, l.skin, 0.5, 1, 0.8, 8), s * r * 0.88, 0, 0));
  } else if (l.face === 'gremlin') for (const s of [-1, 1]) out.push(at(paint(new THREE.ConeGeometry(r * 0.32, r * 1.3, 7), l.skin), s * r * 1.25, r * 0.25, -r * 0.1, 0, 0, s * -1.25));
  return out.map((g) => bind(flatUv(g.translate(c.x, c.y, c.z)), P.HEAD));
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
  const prof: [number, number][] = [
    [0, -0.03],
    [0.13, -0.02],
    [0.155, 0.08],
    [0.15, 0.2],
    [0.165, 0.34],
    [0.175, 0.44],
    [0.13, 0.525],
    [0.06, 0.56],
    [0.055, 0.6],
  ];
  const lathe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x * s * g, y * s)), 16);
  const lp = lathe.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const y = lp.getY(i) / s;
    const b = belly * Math.exp(-(((y - 0.16) / 0.13) ** 2));
    const z = lp.getZ(i);
    lp.setXYZ(i, lp.getX(i) * (1.12 + b * 0.35), lp.getY(i), z * 0.78 + Math.max(0, z / (0.15 * s * g)) * b * 0.13 * s);
  }
  lathe.computeVertexNormals();
  const torso = paint(lathe, shirt);
  const tp = torso.attributes.position;
  const tc = torso.attributes.color;
  const cc = new THREE.Color();
  for (let i = 0; i < tp.count; i += 3) {
    const y = (tp.getY(i) + tp.getY(i + 1) + tp.getY(i + 2)) / 3 / s;
    cc.setHex(y < 0.045 ? l.pants : y > 0.545 ? l.skin : shirt);
    for (let j = i; j < i + 3; j++) tc.setXYZ(j, cc.r, cc.g, cc.b);
  }
  parts.push(bind(flatUv(torso.translate(0, d.hip, 0)), P.TORSO));
  const onTorso = (geo: THREE.BufferGeometry) => parts.push(bind(flatUv(geo), P.TORSO));
  const chest = 0.135 * s * g;
  if (l.coat !== undefined) {
    // Long coat: a flared skirt and lapels.
    onTorso(at(paint(new THREE.CylinderGeometry(0.17 * s * g, 0.25 * s * g, 0.62 * s, 14, 1, true).scale(1.1, 1, 0.85), l.coat), 0, d.hip - 0.24 * s, 0));
    onTorso(at(paint(new THREE.CylinderGeometry(0.19 * s * g, 0.185 * s * g, 0.46 * s, 14, 1, true).scale(1.12, 1, 0.86), l.coat), 0, d.hip + 0.27 * s, 0));
    for (const k of [-1, 1]) onTorso(at(box(0.06 * s, 0.2 * s, 0.02 * s, l.coat, 0.004), k * 0.055 * s, d.hip + 0.42 * s, chest + 0.035 * s, -0.12, 0, k * 0.35));
  }
  if (l.tie !== undefined) onTorso(at(box(0.045 * s, 0.26 * s, 0.014 * s, l.tie, 0.004), 0, d.hip + 0.37 * s, chest + (l.coat !== undefined ? 0.03 : 0.008) * s, -0.1));
  if (l.apron !== undefined) onTorso(at(box(0.24 * s, 0.4 * s, 0.02 * s, l.apron, 0.006), 0, d.hip + 0.17 * s, chest + (belly * 0.11 + 0.012) * s));
  if (l.tag) onTorso(at(box(0.075 * s, 0.035 * s, 0.012 * s, 0xffffff, 0.003), 0.085 * s, d.hip + 0.43 * s, chest + 0.015 * s, -0.1, 0.2));

  parts.push(headGeo(l, d, c[P.HEAD]), ...hairGeo(l, d, c[P.HEAD]));

  // Arms.
  const sleeve = l.sleeve ?? l.coat ?? shirt;
  const shY = d.hip + d.torso - 0.06 * s;
  const k = Math.sqrt(g) * s * (l.limb && l.limb > 1.2 ? 0.8 : 1);
  for (const [sx, a, b] of [[1, P.UAL, P.LAL], [-1, P.UAR, P.LAR]] as const) {
    const x = sx * d.shoulder;
    parts.push(bind(flatUv(at(ball(0.062 * k, sleeve), x, shY, 0)), a));
    parts.push(limb(x, shY, d.ua, d.la - 0.05 * s, 0.058 * k, 0.046 * k, 0.034 * k, a, b, P.TORSO, (t) => (t < (l.longSleeve ? 0.93 : 0.42) ? sleeve : l.skin)));
    const hy = shY - d.ua - d.la + 0.035 * s;
    parts.push(bind(flatUv(at(box(0.05 * k, 0.095 * s, 0.078 * k, l.skin, 0.016 * s), x, hy, 0)), b));
    parts.push(bind(flatUv(at(box(0.024 * s, 0.05 * s, 0.024 * s, l.skin, 0.008), x - sx * 0.01, hy + 0.01 * s, 0.045 * k, 0.4)), b));
    if (l.claws) for (const q of [-1, 0, 1]) parts.push(bind(flatUv(at(paint(new THREE.ConeGeometry(0.011 * s, 0.085 * s, 5), 0xe9e2c8), x, hy - 0.075 * s, q * 0.026 * s, Math.PI)), b));
  }

  // Legs, or a tattered hem for ghosts.
  if (l.ghost) {
    const hem = paint(new THREE.CylinderGeometry(0.15 * s * g, 0.27 * s, 0.95 * s, 14, 5, true), shirt);
    const hp = hem.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      if (hp.getY(i) < -0.4 * s) hp.setY(i, hp.getY(i) + Math.sin(Math.atan2(hp.getZ(i), hp.getX(i)) * 7) * 0.08 * s);
    }
    onTorso(at(hem, 0, d.hip - 0.44 * s, 0));
  } else {
    const shoe = l.shoes ?? 0x23272b;
    for (const [sx, a, b] of [[1, P.THL, P.SHL], [-1, P.THR, P.SHR]] as const) {
      const x = sx * d.hipX;
      parts.push(limb(x, d.hip + 0.03 * s, d.th + 0.03 * s, d.sh - 0.03 * s, 0.082 * k, 0.062 * k, 0.046 * k, a, b, P.TORSO, () => l.pants));
      parts.push(bind(flatUv(at(box(0.092 * k, 0.075 * s, 0.22 * s, shoe, 0.022 * s), x, 0.04 * s, 0.045 * s)), b));
    }
  }
  return { geo: merge(...parts), dims: d, centres: c };
}

// ---- Faces: 48x64 pixel art, redrawn on every change of expression. ----
export function drawFace(c: CanvasRenderingContext2D, l: Look, e: Expr, blink: boolean) {
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  const R = (col: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  };
  c.imageSmoothingEnabled = false;
  R('#fff', 48, 0, 16, 64);
  R(hex(l.skin), 0, 0, 48, 64);
  const dark = `#${new THREE.Color(l.skin).multiplyScalar(0.55).getHexString()}`;
  const ink = '#1a1416';
  const f = l.face ?? 'human';
  const mid = 24;

  if (f === 'ghost' || f === 'long' || f === 'ghoul' || f === 'boss' || (f === 'human' && e === 'wrong')) {
    const big = f === 'long' ? 1 : 0;
    // Hollow eyes with a lit pupil.
    for (const s of [-1, 1]) {
      const x = mid + s * 9 - 5;
      R('#0b0608', x, 21 - big * 2, 10, e === 'ko' ? 3 : 11 + big * 4);
      if (e !== 'ko') R(f === 'ghost' ? '#8fe8ff' : f === 'boss' ? '#ffd23c' : '#ff3b30', x + 3, 25 + (e === 'hurt' ? 3 : 0), 4, 4);
      if (e === 'angry' || f === 'boss') for (let i = 0; i < 6; i++) R('#0b0608', s < 0 ? x + i * 2 : x + 8 - i * 2, 15 + i, 3, 3);
    }
    if (f === 'ghost') {
      R('#0b0608', mid - 5, 41, 10, e === 'ko' ? 4 : 15);
      return;
    }
    // Too many teeth.
    const open = e === 'ko' ? 5 : e === 'calm' ? 8 : 15;
    const w = f === 'long' ? 13 : 17;
    R('#0b0608', mid - w, 42, w * 2, open);
    for (let i = 0; i < w; i += 2) {
      R('#efe6c8', mid - w + i * 2 + 1, 42, 2, Math.min(5, open / 2));
      R('#efe6c8', mid - w + i * 2 + (i % 4 ? 2 : 0), 42 + open - Math.min(4, open / 2), 2, Math.min(4, open / 2));
    }
    if (f === 'boss' && l.moustache) R('#3a2a1c', mid - 12, 37, 24, 5);
    return;
  }
  if (f === 'blank') {
    // Something that has nearly worked out what a face is.
    if (e === 'calm') return;
    R(dark, mid - 12, 24, 6, 2);
    R(dark, mid + 6, 24, 6, 2);
    R(dark, mid - 5, 45, 10, 2);
    return;
  }
  if (f === 'gremlin') {
    for (const s of [-1, 1]) {
      R('#ffe14f', mid + s * 10 - 6, 20, 12, e === 'ko' ? 3 : 12);
      if (e !== 'ko') R(ink, mid + s * 9 - 1, 21, 3, 10);
    }
    R(ink, mid - 15, 43, 30, e === 'calm' ? 3 : 10);
    for (let i = 0; i < 7; i++) R('#fff', mid - 13 + i * 4, 43, 2, 4);
    return;
  }

  // Humans.
  const eyeY = 26;
  if (l.old) {
    R(dark, 6, eyeY + 9, 9, 1);
    R(dark, 33, eyeY + 9, 9, 1);
    R(dark, 12, 9, 24, 1);
    R(dark, 14, 13, 20, 1);
  }
  for (const s of [-1, 1]) {
    const x = mid + s * 9 - 4;
    if (e === 'ko') {
      for (let i = 0; i < 7; i++) {
        R(ink, x + i, eyeY + i - 1, 2, 2);
        R(ink, x + 6 - i, eyeY + i - 1, 2, 2);
      }
    } else if (e === 'hurt' || blink || (e === 'happy' && !l.glasses)) R(ink, x, eyeY + 3, 8, 2);
    else {
      R('#fff', x, eyeY - (e === 'angry' ? 0 : 2), 8, e === 'angry' ? 6 : 9);
      R(ink, x + 2 + (s < 0 ? 1 : 0), eyeY, 4, 5);
      if (l.lipstick) R(ink, x - 1, eyeY - 3, 10, 2);
    }
    // Brows.
    const bc = l.old ? '#e6e2da' : l.hair === 'bald' ? dark : hex(l.hairColor);
    for (let i = 0; i < 5; i++) {
      const slope = e === 'angry' ? (s < 0 ? i : 4 - i) : e === 'hurt' ? (s < 0 ? 4 - i : i) : 0;
      R(bc, x - 1 + i * 2, eyeY - 8 + slope - (e === 'happy' ? 2 : 0), 2, l.old ? 4 : 3);
    }
  }
  const lip = l.lipstick ? '#c21f3f' : dark;
  const my = 45;
  if (e === 'angry') {
    R(ink, mid - 9, my - 1, 18, 9);
    R('#fff', mid - 7, my, 14, 3);
    R('#a8323c', mid - 5, my + 5, 10, 2);
  } else if (e === 'talk') {
    R(lip, mid - 6, my - 2, 12, 10);
    R(ink, mid - 5, my - 1, 10, 7);
  } else if (e === 'hurt') {
    R(ink, mid - 8, my, 16, 6);
    R('#fff', mid - 6, my + 1, 4, 4);
    R('#fff', mid + 2, my + 1, 4, 4);
  } else if (e === 'ko') {
    R(ink, mid - 5, my, 10, 6);
    R('#d8606a', mid, my + 3, 6, 8);
  } else if (e === 'happy') {
    R(lip, mid - 9, my - 2, 18, 2);
    R(lip, mid - 11, my - 4, 3, 3);
    R(lip, mid + 8, my - 4, 3, 3);
    R('#fff', mid - 7, my, 14, 3);
    R(lip, mid - 6, my + 3, 12, 2);
  } else R(lip, mid - 6, my, 12, 3);
  if (l.moustache) R(l.old ? '#e6e2da' : hex(l.hairColor), mid - 9, my - 6, 18, 5);
}
