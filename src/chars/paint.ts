import * as THREE from 'three';
import type { Expr, Look } from './look';

/**
 * Each character carries one small pixel-art sheet:
 *   0-48    face, redrawn whenever the expression or the damage changes
 *   48-64   plain white, for parts coloured by the mesh alone
 *   64-192  clothes, wrapped round the torso with the front in the middle
 *   192-256 folds and seams for sleeves (top half) and trousers (bottom half), tinted by the mesh
 */
export const SHEET = { w: 256, h: 64 } as const;
export const FACE_X = 24;
export const CLOTH = { x: 64, w: 128 } as const;
export const LIMB_X = 192;
export const WHITE_UV: [number, number] = [56 / SHEET.w, 0.5];

type C2 = CanvasRenderingContext2D;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const _c = new THREE.Color();
const _d = new THREE.Color();
/** Darker below 1, toward white above it. */
export const tone = (n: number, k: number) => `#${(k <= 1 ? _c.setHex(n).multiplyScalar(k) : _c.setHex(n).lerp(_d.setHex(0xffffff), k - 1)).getHexString()}`;
const mix = (a: number, b: number, k: number) => `#${_c.setHex(a).lerp(_d.setHex(b), k).getHexString()}`;
type Px = (col: string, x: number, y: number, w?: number, h?: number) => void;
const pen =
  (c: C2, ox = 0): Px =>
  (col, x, y, w = 1, h = 1) => {
    c.fillStyle = col;
    c.fillRect(ox + Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
/** A blocky ellipse. */
const blob = (R: Px, col: string, x: number, y: number, rx: number, ry: number) => {
  for (let j = Math.ceil(-ry); j <= ry; j++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.35)) ** 2)));
    if (w > 0) R(col, x - w, y + j, w * 2, 1);
  }
};
const line = (R: Px, col: string, x0: number, y0: number, x1: number, y1: number, t = 1) => {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) R(col, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, t, t);
};
/** The same scatter every time for the same person. */
const seeded = (l: Look) => {
  let s = (l.skin ^ (l.shirt * 7) ^ (l.hairColor * 3)) >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 0x1000000;
};
const INK = '#1a1416';

/** Everything below the neck. Drawn once. */
export function drawClothes(c: C2, l: Look) {
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#fff';
  c.fillRect(48, 0, 16, 64);
  const R = pen(c, CLOTH.x);
  const rnd = seeded(l);
  const W = CLOTH.w;
  const mid = W / 2;
  const base = l.shirt;
  const trim = l.trim ?? 0xffffff;
  R(hex(base), 0, 0, W, 64);
  const o = l.outfit ?? (l.ghost ? 'sheet' : 'tee');
  // Rows run from the neck (0) to the belt (63).
  if (o === 'flannel') {
    for (let x = 0; x < W; x += 16) R(tone(base, 0.62), x, 0, 6, 64);
    for (let y = 2; y < 64; y += 14) {
      R(tone(base, 0.62), 0, y, W, 5);
      for (let x = 0; x < W; x += 16) R(tone(base, 0.36), x, y, 6, 5);
      R(hex(trim), 0, y + 9, W, 1);
    }
    for (let x = 11; x < W; x += 16) R(hex(trim), x, 0, 1, 64);
  } else if (o === 'stripes') for (let y = 8; y < 64; y += 10) R(hex(trim), 0, y, W, 5);
  else if (o === 'knit') {
    for (let y = 0; y < 64; y += 4) for (let x = (y / 4) % 2 ? 0 : 3; x < W; x += 6) R(tone(base, 0.8), x, y, 3, 2);
    for (let x = 0; x < W; x += 8) for (let k = 0; k < 4; k++) R(hex(trim), x + k, 22 + k, 1, 2), R(hex(trim), x + 7 - k, 22 + k, 1, 2);
  } else if (o === 'floral') for (let i = 0; i < 46; i++) {
    const [x, y] = [rnd() * W, 6 + rnd() * 54];
    R(hex(trim), x - 2, y, 5, 1);
    R(hex(trim), x, y - 2, 1, 5);
    R(tone(base, 0.5), x, y);
  }
  // Creases: darker toward the waist and under the arms.
  for (let i = 0; i < 16; i++) line(R, tone(base, 0.84), rnd() * W, 30 + rnd() * 20, rnd() * W * 0.12 + i * 8, 62);
  for (const s of [-1, 1]) for (let y = 14; y < 46; y += 2) R(tone(base, 0.76), mid + s * (30 + ((y * 7) % 5)), y, 3, 1);

  const buttons = (x: number, from: number, to: number, col: string) => {
    for (let y = from; y < to; y += 9) R(tone(0, 1), x, y + 1, 3, 2), R(col, x, y, 2, 2);
  };
  const placket = () => {
    R(tone(base, 0.66), mid - 3, 4, 1, 60);
    R(tone(base, 0.66), mid + 2, 4, 1, 60);
    buttons(mid - 1, 10, 60, '#f4efe2');
  };
  const vee = (skin: string, deep: number) => {
    for (let y = 0; y < deep; y++) R(skin, mid - (deep - y) * 0.75, y + 2, (deep - y) * 1.5, 1);
  };
  const pocket = (x: number, y: number, w = 11, h = 11) => {
    R(tone(base, 0.62), x, y, w, h);
    R(tone(base, 0.93), x + 1, y + 1, w - 2, h - 2);
    R(tone(base, 0.62), x, y + 2, w, 1);
  };
  const collar = (col: string, edge: string) => {
    for (const s of [-1, 1]) for (let i = 0; i < 10; i++) {
      R(edge, mid + s * (3 + i * 0.9) - 2, 2 + i, 5, 1);
      R(col, mid + s * (4 + i * 0.9) - 2, 1 + i, 5, 1);
    }
  };
  switch (o) {
    case 'scrubs':
      vee(hex(l.skin), 11);
      line(R, tone(base, 0.55), mid - 9, 2, mid, 14);
      line(R, tone(base, 0.55), mid + 9, 2, mid, 14);
      pocket(mid + 8, 20);
      R('#1c2a55', mid + 11, 16, 2, 7);
      R('#c0303a', mid + 14, 17, 2, 6);
      pocket(mid - 23, 44, 13, 14);
      pocket(mid + 10, 44, 13, 14);
      break;
    case 'flannel':
      vee('#d8d4c8', 9);
      placket();
      collar(hex(base), tone(base, 0.4));
      pocket(mid + 9, 17);
      pocket(mid - 20, 17);
      break;
    case 'polo':
      vee(hex(l.skin), 8);
      collar(hex(trim), tone(base, 0.6));
      R(tone(base, 0.7), mid - 2, 9, 4, 12);
      R('#fff', mid - 1, 12, 2, 2);
      R('#fff', mid - 1, 17, 2, 2);
      // A small smug crocodile.
      R('#2f8a3a', mid + 12, 17, 6, 2);
      R('#2f8a3a', mid + 17, 15, 2, 2);
      break;
    case 'shirt':
      placket();
      collar(tone(base, 1.4), tone(base, 0.55));
      pocket(mid + 9, 19);
      R('#2a4fae', mid + 11, 15, 2, 7);
      break;
    case 'blouse':
      vee(hex(l.skin), 14);
      for (let y = 2; y < 40; y += 4) for (const s of [-1, 1]) blob(R, y % 8 ? tone(base, 1.25) : tone(base, 0.82), mid + s * (11 - Math.min(9, y * 0.55)), y, 4, 2);
      for (let k = -4; k <= 4; k++) R('#fff6d8', mid + k * 2.4 - 1, 9 - Math.abs(k) * 1.6 + 3, 2, 2);
      break;
    case 'hoodie':
      vee(tone(base, 0.4), 7);
      R(tone(base, 0.55), mid - 17, 40, 34, 17);
      R(tone(base, 0.92), mid - 16, 41, 32, 15);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 9; i++) R(tone(base, 0.5), mid + s * (16 - i * 0.4) - 1, 41 + i, 2, 1);
        R('#eee', mid + s * 5 - 1, 5, 2, 15);
        R('#999', mid + s * 5 - 1, 20, 2, 3);
      }
      if (l.trim !== undefined) for (let i = 0; i < 7; i++) line(R, hex(trim), mid - 9 + i * 3, 27 + ((i * 5) % 7), mid - 6 + i * 3, 36 - ((i * 3) % 6), 2);
      break;
    case 'hivis':
      for (const s of [-1, 1]) R('#dfe6e4', mid + s * 21 - 4, 0, 8, 64), R(tone(base, 0.7), mid + s * 21 - 5, 0, 1, 64), R(tone(base, 0.7), mid + s * 21 + 4, 0, 1, 64);
      for (const y of [30, 46]) R(tone(base, 0.7), 0, y - 1, W, 9), R('#dfe6e4', 0, y, W, 7);
      R('#c9d418', mid - 1, 0, 2, 64);
      vee('#2f353a', 12);
      break;
    case 'cardigan':
      vee(hex(trim), 34);
      line(R, tone(base, 0.55), mid - 26, 2, mid, 36);
      line(R, tone(base, 0.55), mid + 26, 2, mid, 36);
      buttons(mid - 1, 38, 62, '#e8d9a8');
      pocket(mid - 25, 45, 13, 12);
      pocket(mid + 12, 45, 13, 12);
      break;
    case 'jersey':
      R(hex(trim), 0, 3, W, 5);
      for (const [x, n] of [[mid - 13, 6], [mid + 2, 9]] as const) {
        for (const seg of n === 6 ? 'abcdeg'.slice(1) + 'a' : 'abcdfg') {
          const S: Record<string, [number, number, number, number]> = { a: [0, 0, 11, 3], g: [0, 11, 11, 3], d: [0, 22, 11, 3], f: [0, 0, 3, 13], e: [0, 12, 3, 13], b: [8, 0, 3, 13], c: [8, 12, 3, 13] };
          const [a, b, w, h] = S[seg];
          R(hex(trim), x + a, 18 + b, w, h);
        }
      }
      break;
    case 'suit':
      vee('#efeae0', 40);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 38; i++) R(tone(base, 1.18), mid + s * (30 - i * 0.78) - 3, 2 + i, 6, 1);
        line(R, tone(base, 0.4), mid + s * 33, 2, mid + s * 3, 40);
        pocket(mid + s * 22 - 6, 46, 12, 3);
      }
      R('#efeae0', mid + 18, 21, 7, 3);
      buttons(mid - 1, 44, 60, tone(base, 0.4));
      break;
    case 'rags': {
      // What is left of a shirt, with what is left of somebody inside it.
      const skin = l.skin;
      const hole = (x: number, y: number, w: number, h: number) => {
        for (let j = 0; j < h; j++) {
          const a = rnd() * 4;
          const b = rnd() * 4;
          R(tone(base, 0.4), x + a - 1, y + j, w - a - b + 2, 1);
          R(tone(skin, 0.86), x + a, y + j, w - a - b, 1);
        }
      };
      hole(mid - 22, 20, 40, 27);
      for (let y = 23; y < 45; y += 5) for (const s of [-1, 1]) line(R, tone(skin, 1.3), mid + s * 2, y, mid + s * 15, y + 3, 2), line(R, tone(skin, 0.42), mid + s * 2, y + 2, mid + s * 15, y + 5);
      R(tone(skin, 1.15), mid - 2, 20, 3, 25);
      hole(6, 30, 20, 16);
      hole(W - 24, 12, 16, 22);
      hole(mid + 24, 48, 14, 12);
      collar(tone(base, 1.12), tone(base, 0.4));
      for (let i = 0; i < 40; i++) R(tone(base, 0.7), rnd() * W, rnd() * 64, 2, 2);
      // Still wearing the badge.
      R('#fff', mid + 19, 12, 15, 9);
      R('#c3202b', mid + 19, 12, 15, 3);
      R(INK, mid + 21, 17, 10, 1);
      break;
    }
    case 'bare':
      blob(R, tone(base, 1.2), mid, 42, 20, 17);
      for (let i = 0; i < 26; i++) blob(R, tone(base, 0.72), rnd() * W, rnd() * 64, 2, 1);
      R(tone(base, 0.45), mid - 1, 44, 2, 2);
      for (const s of [-1, 1]) line(R, tone(base, 0.7), mid + s * 3, 20, mid + s * 13, 22);
      break;
    case 'doll':
      // Seams.
      for (const y of [16, 40]) R(tone(base, 0.6), 0, y, W, 1), R(tone(base, 1.4), 0, y + 1, W, 1);
      for (const s of [-1, 1]) R(tone(base, 0.6), mid + s * 32, 16, 1, 25);
      break;
    case 'sheet':
      for (let x = 0; x < W; x += 9) line(R, tone(base, 0.8), x, 4, x + rnd() * 6 - 3, 63, 2);
      break;
    case 'tee':
      for (let x = -9; x <= 9; x++) R(tone(base, 0.62), mid + x, 7 - Math.round(Math.sqrt(81 - x * x) * -0.35) - 3, 1, 2);
      if (l.trim !== undefined) {
        blob(R, hex(trim), mid, 28, 11, 9);
        R(hex(base), mid - 6, 24, 4, 3);
        R(hex(base), mid + 2, 24, 4, 3);
        R(hex(base), mid - 5, 31, 10, 2);
      }
      break;
  }
  if (o !== 'bare' && o !== 'doll' && o !== 'sheet') {
    // Belt.
    R('#2a211b', 0, 59, W, 5);
    R('#c9a84e', mid - 4, 59, 8, 5);
    R('#2a211b', mid - 2, 60, 4, 3);
  }

  // Greyscale, multiplied by the colour of whatever limb wears it.
  const L = pen(c, LIMB_X);
  L('#fff', 0, 0, 64, 64);
  if (o === 'flannel') {
    for (let x = 0; x < 64; x += 16) L('#a8a8a8', x, 0, 6, 32);
    for (let y = 2; y < 32; y += 10) L('#8e8e8e', 0, y, 64, 3);
  }
  for (let i = 0; i < 22; i++) {
    const [x, y] = [rnd() * 64, rnd() * 30];
    line(L, '#d2d2d2', x, y, x + 9, y + 3);
  }
  for (let i = 0; i < 26; i++) {
    const [x, y] = [rnd() * 64, 34 + rnd() * 28];
    line(L, i % 3 ? '#cfcfcf' : '#e4e4e4', x, y, x + 8, y + 2 - rnd() * 4);
  }
  // Trouser seams and worn knees.
  for (const x of [15, 47]) L('#a4a4a4', x, 32, 1, 32), L('#dadada', x + 1, 32, 1, 32);
  blob(L, '#f4f4f4', 32, 47, 9, 4);
  if (o === 'rags') for (let i = 0; i < 12; i++) blob(L, '#8c8c8c', rnd() * 64, rnd() * 64, 3, 2);
}

// ---- Faces: 48x64 pixels, and only those pixels. ----
export function drawFace(c: C2, l: Look, e: Expr, blink: boolean, hurt = 0) {
  c.save();
  c.beginPath();
  c.rect(0, 0, 48, 64);
  c.clip();
  c.imageSmoothingEnabled = false;
  const R = pen(c);
  R(hex(l.skin), 0, 0, 48, 64);
  const f = l.face ?? 'human';
  if (f === 'human') human(R, l, e, blink, hurt);
  else {
    ({ ghoul, long, ghost, gremlin, boss, blank })[f](R, l, e);
    cracks(R, l, f === 'blank' && e === 'calm' ? Math.min(hurt, 1) : hurt);
  }
  c.restore();
}

/** Creatures come apart rather than bruise. */
function cracks(R: Px, l: Look, n: number) {
  const ooze = l.ooze ?? 0x3a2a3a;
  const runs: [number, number][][] = [
    [[6, 14], [12, 17], [11, 21], [17, 24]],
    [[42, 30], [37, 34], [39, 38], [33, 41], [34, 45]],
    [[24, 3], [27, 8], [23, 12], [28, 17], [26, 21]],
  ];
  for (let i = 0; i < n; i++) {
    const p = runs[i];
    for (let k = 1; k < p.length; k++) {
      line(R, hex(ooze), p[k - 1][0] + 1, p[k - 1][1], p[k][0] + 1, p[k][1], 2);
      line(R, tone(l.skin, 0.25), ...p[k - 1], ...p[k]);
    }
    const [x, y] = p[p.length - 1];
    R(hex(ooze), x, y, 2, 7 + i * 2);
    R(tone(ooze, 1.5), x, y + 6 + i * 2, 2, 2);
    blob(R, tone(l.skin, 0.7), p[1][0], p[1][1] - 4, 3, 2);
  }
}

function human(R: Px, l: Look, e: Expr, blink: boolean, hurt: number) {
  const skin = l.skin;
  const mid = 24;
  const dark = tone(skin, 0.55);
  const shade = tone(skin, 0.8);
  const ink = INK;
  // Cheeks, brow and jaw. Everything fades out before the edge, where the painted front meets the plain sides.
  blob(R, tone(skin, 1.12), mid, 12, 12, 5);
  for (const s of [-1, 1]) blob(R, mix(skin, 0xe0584a, l.old ? 0.16 : 0.24), mid + s * 13, 37, 4, 3);
  R(shade, mid - 4, 39, 8, 1);
  R(shade, mid - 6, 56, 12, 2);
  if (l.beard) {
    const b = l.old ? 0xe6e2da : l.hairColor;
    for (let y = 40; y < 64; y++) R(hex(b), 4 + Math.max(0, 48 - y) * 0.5, y, 40 - Math.max(0, 48 - y), 1);
    for (let i = 0; i < 30; i++) R(tone(b, 0.75), 6 + ((i * 17) % 36), 46 + ((i * 7) % 17), 1, 2);
  }
  if (l.old) {
    for (const s of [-1, 1]) {
      line(R, shade, mid + s * 5, 34, mid + s * 13, 36);
      line(R, dark, mid + s * 8, 40, mid + s * 11, 48);
      line(R, shade, mid + s * 15, 25, mid + s * 18, 28);
    }
    R(shade, 12, 8, 24, 1);
    R(shade, 14, 12, 20, 1);
  }

  if (e === 'wrong') {
    // Eyes gone to pinpricks, smile gone to the ears, and those are not all its own teeth.
    for (const s of [-1, 1]) {
      blob(R, '#0b0608', mid + s * 10, 26, 6, 7);
      R('#fff', mid + s * 10 - 1, 26, 2, 2);
    }
    for (let x = -19; x <= 19; x++) {
      const y = 48 - Math.round((x * x) / 26);
      R('#0b0608', mid + x, y, 1, 9);
      if (x % 4) R('#f1e8cf', mid + x, y + 1, 1, 3), R('#f1e8cf', mid + x, y + 5, 1, 3);
    }
    return;
  }

  const eyeY = 27;
  const iris = [0x5a3a1c, 0x3a6a8a, 0x4a7a3a, 0x6a5a2a][(l.skin ^ l.shirt) & 3];
  const bc = l.old ? '#e6e2da' : l.hair === 'bald' ? dark : hex(l.hairColor);
  for (const s of [-1, 1]) {
    const x = mid + s * 10;
    // The left eye is the one that swells shut.
    const shut = hurt >= 2 && s < 0;
    if (shut) {
      blob(R, mix(skin, 0x5a2a6a, 0.6), x, eyeY, 7, 7);
      blob(R, mix(skin, 0x3a1a4a, 0.75), x, eyeY + 2, 6, 4);
    }
    if (e === 'ko') {
      line(R, ink, x - 4, eyeY - 4, x + 3, eyeY + 3, 2);
      line(R, ink, x + 3, eyeY - 4, x - 4, eyeY + 3, 2);
    } else if (e === 'hurt') {
      // Squeezed tight.
      line(R, ink, x - s * 5, eyeY - 4, x + s * 3 - 1, eyeY, 2);
      line(R, ink, x - s * 5, eyeY + 4, x + s * 3 - 1, eyeY, 2);
    } else if (blink || shut) {
      R(shut ? ink : dark, x - 5, eyeY + 1, 10, 2);
      if (l.lipstick) R(ink, x - 6 + (s < 0 ? 0 : 10), eyeY, 2, 2);
    } else if (e === 'happy') {
      for (let k = -5; k < 5; k++) R(ink, x + k, eyeY + 1 - Math.round(3 * Math.sqrt(1 - ((k + 0.5) / 5.5) ** 2)), 1, 2);
    } else {
      const wide = e === 'shock';
      blob(R, tone(skin, 0.72), x, eyeY, wide ? 7 : 6, wide ? 8 : 6);
      blob(R, '#fff', x, eyeY, wide ? 6 : 5, wide ? 7 : 5);
      const px = x + (wide ? 0 : -s);
      if (wide) blob(R, ink, px, eyeY, 2, 2);
      else {
        blob(R, hex(iris), px, eyeY, 3, 3);
        R(ink, px - 1, eyeY - 1, 2, 3);
        R('#fff', px, eyeY - 2, 1, 1);
      }
      if (e === 'angry') for (let k = 0; k < 11; k++) R(tone(skin, 0.86), x - 5 + k, eyeY - 6, 1, Math.round((s < 0 ? k : 10 - k) * 0.42) + 1);
      else if (!wide) R(tone(skin, 0.86), x - 5, eyeY - 6, 10, 3 + (l.old ? 1 : 0));
      if (l.lipstick) {
        R(ink, x - 5, eyeY - (wide ? 7 : 4), 10, 1);
        R(ink, x + s * 5 - (s < 0 ? 2 : 0), eyeY - 5, 2, 2);
      }
    }
    const lift = { angry: 3, hurt: 1, shock: -5, happy: -3, ko: 0, talk: -1, calm: 0, wrong: 0 }[e];
    for (let i = 0; i < 11; i++) {
      // i = 10 is the end nearest the nose.
      const slope = e === 'angry' ? i * 0.5 : e === 'hurt' || e === 'shock' || e === 'ko' ? -i * 0.35 : -Math.abs(i - 5) * -0.2;
      R(bc, s < 0 ? x - 5 + i : x + 4 - i, eyeY - 11 + lift + slope, 1, l.old ? 4 : l.lipstick ? 2 : 3);
    }
  }

  const lip = l.lipstick ? '#c21f3f' : tone(skin, 0.58);
  const my = 48;
  const gap = hurt >= 3;
  const teeth = (x: number, y: number, w: number, h: number) => {
    R('#fbf7ea', x, y, w, h);
    for (let k = 3; k < w; k += 3) R('#d2cbb6', x + k, y, 1, h);
    if (gap) R(INK, x + 3, y, 3, h);
  };
  if (l.moustache) blob(R, l.old ? '#e6e2da' : hex(l.hairColor), mid, 43, 11, 2);
  switch (e) {
    case 'angry':
      R(lip, mid - 11, my - 3, 22, 13);
      R(INK, mid - 10, my - 2, 20, 11);
      teeth(mid - 9, my - 2, 18, 4);
      teeth(mid - 8, my + 5, 16, 3);
      break;
    case 'talk':
      blob(R, lip, mid, my + 1, 8, 6);
      blob(R, INK, mid, my + 1, 7, 5);
      teeth(mid - 5, my - 3, 10, 2);
      blob(R, '#c4505a', mid, my + 4, 4, 1);
      break;
    case 'shock':
      blob(R, lip, mid, my + 3, 6, 9);
      blob(R, INK, mid, my + 3, 5, 8);
      blob(R, '#c4505a', mid, my + 8, 3, 2);
      break;
    case 'hurt':
      for (let k = -10; k < 10; k++) R(INK, mid + k, my + (((k + 20) >> 2) % 2 ? 2 : 0), 1, 7);
      teeth(mid - 9, my + 2, 18, 4);
      break;
    case 'ko':
      blob(R, INK, mid, my + 2, 7, 4);
      R('#d8606a', mid + 1, my + 3, 7, 9);
      R('#b0444e', mid + 4, my + 4, 1, 6);
      break;
    case 'happy':
      for (let k = 0; k < 8; k++) R(k < 6 ? INK : lip, mid - 11 + k, my - 2 + k, 22 - k * 2, 1);
      teeth(mid - 9, my - 1, 18, 3);
      R(shade, mid - 14, my - 5, 2, 4);
      R(shade, mid + 12, my - 5, 2, 4);
      break;
    default: {
      // Resting face: a bit different on everybody.
      const smirk = ((l.shirt >> 3) % 3) - 1;
      R(lip, mid - 7, my + 1, 14, 2);
      R(lip, mid + (smirk < 0 ? -9 : 7), my + (smirk ? -1 : 2), 2, 2);
      R(tone(skin, 0.86), mid - 4, my + 5, 8, 1);
      if (l.lipstick) R(lip, mid - 5, my - 1, 4, 2), R(lip, mid + 1, my - 1, 4, 2), R(lip, mid - 4, my + 3, 8, 1);
    }
  }

  if (hurt >= 1) {
    blob(R, mix(skin, 0xc0405a, 0.55), mid + 13, 38, 5, 5);
    blob(R, mix(skin, 0x8a2a5a, 0.55), mid + 14, 39, 3, 3);
  }
  if (hurt >= 2) {
    // Somebody had a plaster on them.
    for (let k = 0; k < 14; k++) R(k > 4 && k < 9 ? '#f4dcb4' : '#e2b98a', mid + 2 + k, 11 + k * 0.35, 1, 5);
    R('#c99a68', mid + 8, 14);
    R('#c99a68', mid + 9, 16);
  }
  if (hurt >= 3) {
    blob(R, mix(skin, 0x7a2a5a, 0.6), mid - 10, my + 1, 4, 4);
    blob(R, mix(skin, 0x5a2a6a, 0.5), mid - 16, 40, 3, 4);
    for (const [a, b] of [[4, 16], [7, 13], [10, 16]]) R('#fff', a, b, 2, 2);
  }
}

function ghoul(R: Px, l: Look, e: Expr) {
  const skin = l.skin;
  const wide = e === 'angry' || e === 'wrong' || e === 'shock';
  // Rot, sunken cheeks, veins.
  for (const [x, y, a, b] of [[10, 10, 6, 4], [38, 16, 4, 5], [9, 44, 3, 6], [36, 6, 5, 2]]) blob(R, tone(skin, 0.74), x, y, a, b);
  for (const s of [-1, 1]) blob(R, tone(skin, 0.6), 24 + s * 15, 40, 4, 8);
  line(R, mix(skin, 0x4a3a7a, 0.5), 30, 3, 34, 9);
  line(R, mix(skin, 0x4a3a7a, 0.5), 34, 9, 32, 14);
  // One eye bulging and useless, one far back in the socket and very much not.
  blob(R, tone(skin, 0.4), 14, 25, 9, 9);
  blob(R, tone(skin, 0.35), 34, 26, 7, 7);
  blob(R, '#0c0a08', 34, 26, 5, 6);
  if (e === 'ko') {
    line(R, INK, 9, 20, 18, 29, 2);
    line(R, INK, 18, 20, 9, 29, 2);
  } else {
    blob(R, e === 'hurt' ? '#b8b47c' : '#efe9b4', 14, 25, 7, e === 'hurt' ? 3 : 7);
    line(R, '#c4685a', 8, 22, 12, 24);
    line(R, '#c4685a', 9, 29, 12, 27);
    blob(R, INK, e === 'hurt' ? 17 : 13, wide ? 25 : 27, 1, 1);
    blob(R, '#ff4a26', 34, 26, wide ? 3 : 2, e === 'hurt' ? 1 : wide ? 3 : 2);
    R('#ffd890', 34, 25, 1, 1);
  }
  if (wide) for (let i = 0; i < 9; i++) R(tone(skin, 0.45), 27 + i, 21 - i * 0.6, 1, 4), R(tone(skin, 0.45), 21 - i, 19 - i * 0.6, 1, 4);
  // No nose to speak of.
  line(R, '#17110d', 22, 35, 21, 39, 2);
  line(R, '#17110d', 26, 35, 27, 39, 2);
  // A jaw hanging by one side.
  const drop = e === 'ko' ? 12 : wide ? 18 : e === 'talk' ? 14 : e === 'hurt' ? 7 : 10;
  for (let x = 6; x < 43; x++) {
    const slant = Math.round((x - 6) * 0.1);
    R(tone(skin, 0.4), x, 41 + slant, 1, drop + 2);
    R('#160809', x, 42 + slant, 1, drop);
  }
  blob(R, '#7a3040', 26, 42 + drop, 8, 2);
  [[8, 5], [13, 3], [19, 6], [24, 4], [31, 5], [37, 4]].forEach(([x, h], i) => {
    R(i % 3 ? '#d8cc92' : '#b09a58', x, 42 + x * 0.1, 3, h);
    if (i % 2) R('#cabd84', x - 4, 42 + drop + x * 0.1 - 4, 3, 4);
  });
  // Cheek worn through to the back teeth.
  blob(R, '#3a1c1a', 41, 42, 3, 4);
  R('#d8cc92', 39, 40, 2, 3);
  R('#d8cc92', 42, 40, 2, 3);
  R('#d8cc92', 40, 44, 2, 2);
}

function long(R: Px, l: Look, e: Expr) {
  const skin = l.skin;
  // Almost nothing there: two holes too far apart, and a line.
  for (const s of [-1, 1]) {
    blob(R, tone(skin, 0.72), 24 + s * 12, 24, 5, 7);
    if (e === 'hurt' || e === 'ko') {
      R('#050406', 24 + s * 12 - 4, 24, 8, 2);
      continue;
    }
    blob(R, '#050406', 24 + s * 12, 24, 4, 6);
    R('#fff', 24 + s * 12 - 1, e === 'calm' ? 26 : 23, 2, 2);
    R(tone(skin, 0.78), 24 + s * 12, 31, 1, 9);
  }
  const open = e === 'angry' || e === 'talk' || e === 'wrong' || e === 'shock';
  if (open) {
    // It opens the other way.
    blob(R, tone(skin, 0.6), 24, 45, 9, 18);
    blob(R, '#0a0306', 24, 45, 7, 16);
    for (let y = 31; y < 60; y += 3) {
      const w = Math.round(7 * Math.sqrt(Math.max(0, 1 - ((y - 45) / 16.4) ** 2)));
      R('#f3ecda', 24 - w, y, Math.min(4, w), 1);
      R('#f3ecda', 24 + w - Math.min(4, w), y + 1, Math.min(4, w), 1);
    }
  } else {
    for (let x = -17; x <= 17; x++) R('#120a10', 24 + x, 50 - Math.round((x * x) / 40), 1, 1);
    for (let x = -15; x <= 15; x += 5) R('#120a10', 24 + x, 47 - Math.round((x * x) / 40), 1, 7);
  }
}

function ghost(R: Px, l: Look, e: Expr) {
  for (const s of [-1, 1]) {
    const x = 24 + s * 10;
    if (e === 'ko' || e === 'hurt') {
      line(R, '#0a1a24', x - 5, 27 - s * 2, x + 4, 27 + s * 2, 3);
      continue;
    }
    // Sad on the outside, lit on the inside.
    for (let i = -2; i <= 2; i++) blob(R, '#0a1a24', x + i, 25 - i * s * 1.2, 4, e === 'angry' ? 7 : 9);
    blob(R, '#7ff0ff', x, 27, 2, e === 'angry' ? 4 : 3);
    R('#fff', x, 25, 1, 2);
    R(tone(l.skin, 0.72), x - 1, 36, 2, 14);
    R('#7ff0ff', x - 1, 40 + s * 3, 2, 4);
    if (e === 'angry') line(R, '#0a1a24', x - 6, s < 0 ? 12 : 18, x + 6, s < 0 ? 18 : 12, 2);
  }
  const h = e === 'ko' ? 3 : e === 'calm' ? 6 : 11;
  blob(R, '#0a1a24', 24, 50, 6, h);
  if (h > 6) blob(R, '#1f6a80', 24, 55, 3, 4);
}

function gremlin(R: Px, l: Look, e: Expr) {
  const skin = l.skin;
  for (let i = 0; i < 12; i++) blob(R, tone(skin, 0.76), (i * 19) % 46, (i * 13) % 20, 2, 1);
  for (const s of [-1, 1]) {
    const x = 24 + s * 11;
    blob(R, tone(skin, 0.5), x, 24, 10, 10);
    if (e === 'ko') {
      line(R, INK, x - 5, 19, x + 4, 28, 2);
      line(R, INK, x + 4, 19, x - 5, 28, 2);
    } else {
      blob(R, '#ffd92e', x, 24, 8, e === 'hurt' ? 3 : 8);
      blob(R, '#ff9d1e', x, 27, 6, e === 'hurt' ? 1 : 4);
      blob(R, INK, x - s, 24, 1, e === 'hurt' ? 2 : 7);
      R('#fff', x + 2, 19, 2, 2);
    }
    if (e === 'angry') for (let i = 0; i < 14; i++) R(tone(skin, 0.6), x - 7 + i, 14 + (s < 0 ? i : 13 - i) * 0.5, 1, 4);
  }
  for (const y of [33, 36, 39]) R(tone(skin, 0.62), 19, y, 10, 1);
  const open = e === 'calm' ? 5 : 13;
  R(INK, 5, 45, 38, open);
  for (let i = 0; i < 9; i++) {
    const h = [6, 3, 5, 2, 4, 3, 6, 2, 5][i];
    R('#fdf6d2', 6 + i * 4, 45 + open - h, 3, h);
    if (open > 6 && i % 2) R('#fdf6d2', 7 + i * 4, 45, 2, 4);
  }
  if (open > 6) blob(R, '#d8506a', 26, 55, 6, 2);
}

function boss(R: Px, l: Look, e: Expr) {
  const skin = l.skin;
  blob(R, tone(skin, 1.15), 24, 9, 12, 4);
  // A brow you could shelve stock on.
  R(tone(skin, 0.42), 3, 17, 42, 6);
  R(tone(skin, 1.12), 5, 15, 38, 3);
  line(R, tone(skin, 0.5), 21, 6, 23, 14, 2);
  line(R, tone(skin, 0.5), 27, 6, 25, 14, 2);
  for (const s of [-1, 1]) {
    const x = 24 + s * 10;
    blob(R, '#0c0404', x, 26, 7, 4);
    if (e === 'ko') R('#ffcf3c', x - 4, 26, 8, 1);
    else {
      blob(R, '#ffcf3c', x, 26, 5, e === 'hurt' ? 1 : 3);
      R('#5a0a06', x - s, 23, 2, e === 'hurt' ? 3 : 6);
    }
    line(R, tone(skin, 0.6), x + s * 4, 32, x + s * 2, 39);
    // Tusks.
    for (let i = 0; i < 9; i++) R('#efe2bc', 24 + s * 14 - 2 + i * 0.2, 50 - i, 4 - i * 0.35, 1);
  }
  const open = e === 'calm' ? 7 : e === 'ko' ? 5 : 14;
  R('#120404', 12, 46, 24, open);
  for (let i = 0; i < 6; i++) {
    R(i === 1 ? '#e8b030' : '#efe2bc', 12 + i * 4, 46, 3, Math.min(5, open - 1));
    if (open > 9) R('#dccf9e', 13 + i * 4, 42 + open, 3, 4);
  }
  if (l.moustache) {
    blob(R, '#241408', 24, 42, 13, 3);
    R('#241408', 9, 38, 4, 4);
    R('#241408', 35, 38, 4, 4);
  }
}

function blank(R: Px, l: Look, e: Expr) {
  const dent = tone(l.skin, 0.86);
  // Something that has nearly worked out what a face is.
  R(tone(l.skin, 0.7), 24, 0, 1, 64);
  for (const s of [-1, 1]) blob(R, dent, 24 + s * 10, 26, 6, 5);
  blob(R, dent, 24, 48, 8, 2);
  if (e === 'calm') return;
  for (const s of [-1, 1]) {
    blob(R, tone(l.skin, 0.5), 24 + s * 10, 26, 5, 4);
    R('#241c1a', 24 + s * 10 - 2, 25, 4, 3);
  }
  for (let x = -12; x <= 12; x++) R('#241c1a', 24 + x, 50 - Math.round((x * x) / 24), 1, 2);
}
