import * as THREE from 'three';
import { lit } from '../world/light';
import type { UvRect } from './build';

/** All product labels, signs and wear live in one 1024px atlas so every prop shares one material. */
const N = 8;
const S = 128;
type Draw = (c: CanvasRenderingContext2D) => void;

const tiles = new Map<string, number>();
let ctx: CanvasRenderingContext2D;
let next = 0;

const put = (name: string, draw: Draw) => {
  const i = next++;
  if (i >= N * N) throw new Error('atlas full');
  tiles.set(name, i);
  ctx.save();
  ctx.translate((i % N) * S, Math.floor(i / N) * S);
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.clip();
  draw(ctx);
  ctx.restore();
};

export function uvOf(name: string): UvRect {
  const i = tiles.get(name);
  if (i === undefined) throw new Error(`no atlas tile "${name}"`);
  const e = 0.5 / (N * S);
  const x = i % N;
  const y = Math.floor(i / N);
  return [x / N + e, 1 - (y + 1) / N + e, (x + 1) / N - e, 1 - y / N - e];
}

const fill = (c: CanvasRenderingContext2D, col: string, x = 0, y = 0, w = S, h = S) => {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
};
const text = (c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, col: string, font = 'Bungee', rot = 0) => {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.font = `${size}px ${font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(s, 0, 0);
  c.restore();
};
const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, ry = r) => {
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(x, y, r, ry, 0, 0, 7);
  c.fill();
};
const bars = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
  fill(c, '#fff', x, y, w, h);
  let i = 2;
  let k = 0;
  while (i < w - 3) {
    const b = [1, 2, 1, 3, 1, 1, 2][k++ % 7];
    fill(c, '#111', x + i, y + 2, b, h - 4);
    i += b + 1 + (k % 2);
  }
};

export let atlas: THREE.CanvasTexture;
/** The one material nearly every solid thing in the game uses. */
export let matProp: THREE.MeshLambertMaterial;
export let matGlow: THREE.MeshBasicMaterial;

export function makeAtlas() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = N * S;
  ctx = cv.getContext('2d')!;
  fill(ctx, '#fff', 0, 0, N * S, N * S);

  put('white', (c) => fill(c, '#fff'));
  put('cola', (c) => {
    fill(c, '#c3202b');
    for (const x of [32, 96]) {
      disc(c, x, 60, 27, '#fff', 34);
      text(c, 'FIZZ', x, 60, 19, '#c3202b', 'Bungee', -0.25);
      fill(c, '#7d0f18', x - 32, 108, 64, 8);
    }
  });
  put('energy', (c) => {
    fill(c, '#14181c');
    for (const x of [32, 96]) {
      c.fillStyle = '#b8f818';
      c.beginPath();
      c.moveTo(x + 8, 12);
      c.lineTo(x - 18, 62);
      c.lineTo(x - 2, 62);
      c.lineTo(x - 10, 110);
      c.lineTo(x + 20, 50);
      c.lineTo(x + 3, 50);
      c.fill();
      text(c, 'WIRED', x, 118, 13, '#b8f818');
    }
  });
  put('water', (c) => {
    fill(c, '#8ecbe8');
    fill(c, '#1f5fa8', 0, 38, S, 48);
    for (const x of [32, 96]) text(c, 'WET', x, 62, 22, '#fff');
  });
  put('milk', (c) => {
    fill(c, '#f3efe4');
    fill(c, '#2b62b5', 0, 84, S, 44);
    text(c, 'MILK', 64, 46, 34, '#2b62b5');
    text(c, '(probably)', 64, 72, 16, '#555', 'VT323');
    bars(c, 74, 98, 44, 22);
  });
  put('beer', (c) => {
    fill(c, '#7a4214');
    fill(c, '#e9c860', 0, 36, S, 58);
    for (const x of [32, 96]) {
      text(c, 'OLD', x, 52, 15, '#6b1d12');
      text(c, 'SOCK', x, 72, 18, '#6b1d12');
    }
  });
  put('chips', (c) => {
    fill(c, '#e88a16');
    fill(c, '#f7d23c', 0, 0, S, 14);
    fill(c, '#f7d23c', 0, 114, S, 14);
    disc(c, 64, 78, 34, '#f4d06a', 24);
    disc(c, 54, 72, 18, '#e3b244', 12);
    text(c, 'KRONCH', 64, 36, 25, '#fff', 'Bungee', -0.1);
    text(c, 'air flavour', 64, 106, 16, '#7a3200', 'VT323');
  });
  put('candy', (c) => {
    fill(c, '#5b2a86');
    fill(c, '#f2c230', 0, 0, S, 10);
    fill(c, '#f2c230', 0, 118, S, 10);
    text(c, 'NUB', 64, 66, 48, '#fff', 'Bungee', -0.12);
  });
  put('cereal', (c) => {
    fill(c, '#1fa39a');
    disc(c, 64, 84, 46, '#fff', 30);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = 6 + i * 2.6;
      c.strokeStyle = ['#e24b4b', '#f2b632', '#5b7de0'][i % 3];
      c.lineWidth = 5;
      c.beginPath();
      c.arc(64 + Math.cos(a) * r, 82 + Math.sin(a) * r * 0.6, 5, 0, 7);
      c.stroke();
    }
    text(c, 'SAD-O\u2019s', 64, 28, 27, '#fff36b');
  });
  put('soup', (c) => {
    fill(c, '#f1ead8');
    fill(c, '#b32a22', 0, 0, S, 58);
    for (const x of [32, 96]) {
      text(c, 'SOUP', x, 34, 20, '#fff');
      text(c, 'hot water', x, 78, 14, '#333', 'VT323');
      text(c, 'w/ memories', x, 92, 13, '#333', 'VT323');
    }
  });
  put('tp', (c) => {
    fill(c, '#fbfbf7');
    c.strokeStyle = '#d5dbe2';
    c.lineWidth = 2;
    for (let i = 0; i < 9; i++) c.strokeRect(4 + (i % 3) * 42, 4 + Math.floor(i / 3) * 42, 36, 36);
  });
  put('mag', (c) => {
    fill(c, '#e64f8a');
    text(c, 'GHOUL', 64, 22, 30, '#fff');
    text(c, 'DIGEST', 64, 42, 16, '#fff');
    disc(c, 64, 88, 26, '#9fd08c', 30);
    disc(c, 55, 82, 6, '#fff');
    disc(c, 73, 82, 6, '#fff');
    disc(c, 56, 83, 2.5, '#000');
    disc(c, 72, 83, 2.5, '#000');
    fill(c, '#401', 52, 98, 24, 5);
  });
  put('pet', (c) => {
    fill(c, '#3f7d3a');
    text(c, 'DOG', 64, 32, 34, '#ffe27a');
    text(c, 'FOOD', 64, 62, 26, '#ffe27a');
    disc(c, 64, 96, 13, '#fff', 11);
    for (const [x, y] of [[46, 84], [58, 76], [71, 76], [83, 84]]) disc(c, x, y, 5.5, '#fff');
  });
  put('bleach', (c) => {
    fill(c, '#e9f2f7');
    fill(c, '#2380c9', 0, 40, S, 56);
    for (const x of [32, 96]) {
      text(c, 'BLEACH', x, 58, 13, '#fff');
      text(c, 'not milk', x, 78, 16, '#ffe27a', 'VT323');
    }
  });
  put('donuts', (c) => {
    fill(c, '#f6bcd0');
    for (const [x, y, k] of [[34, 88, '#e85b96'], [64, 88, '#7a4214'], [94, 88, '#fff']] as const) {
      disc(c, x, y, 14, '#d99a4e');
      disc(c, x, y, 11, k);
      disc(c, x, y, 4, '#f6bcd0');
    }
    text(c, 'DAY OLD', 64, 28, 22, '#7a2447');
    text(c, 'DONUTS', 64, 52, 24, '#7a2447');
  });
  put('bun', (c) => {
    fill(c, '#d9964a');
    for (let i = 0; i < 40; i++) disc(c, (i * 47) % S, (i * 31) % S, 2.4, '#f6e2b4', 1.5);
  });
  put('cheese', (c) => {
    fill(c, '#f7b52c');
    for (const [x, y, r] of [[30, 34, 12], [86, 50, 16], [46, 92, 10], [100, 102, 8]]) disc(c, x, y, r, '#dd9617');
  });
  put('tomato', (c) => {
    fill(c, '#d8362a');
    disc(c, 64, 64, 52, '#ee6a50');
    for (let i = 0; i < 6; i++) disc(c, 64 + Math.cos(i * 1.047) * 28, 64 + Math.sin(i * 1.047) * 28, 12, '#c9291f', 9);
  });
  put('fries', (c) => {
    fill(c, '#cf2b24');
    fill(c, '#f3c22d', 0, 0, S, 16);
    text(c, 'FRIES?', 64, 74, 28, '#f3c22d', 'Bungee', -0.1);
  });
  put('cup', (c) => {
    fill(c, '#f5f1e6');
    fill(c, '#0f7f78', 0, 52, S, 30);
    fill(c, '#ee5a36', 0, 86, S, 8);
    for (const x of [32, 96]) text(c, '1AM', x, 68, 20, '#fff');
  });
  put('cash', (c) => {
    fill(c, '#7fae74');
    c.strokeStyle = '#33602f';
    c.lineWidth = 6;
    c.strokeRect(6, 6, S - 12, S - 12);
    disc(c, 64, 64, 28, '#cfe6bf', 34);
    text(c, '$', 64, 66, 48, '#33602f');
  });
  put('ketchup', (c) => {
    fill(c, '#c9201c');
    for (const x of [32, 96]) text(c, 'KETCH', x, 64, 16, '#fff');
  });
  put('mustard', (c) => {
    fill(c, '#e9b414');
    for (const x of [32, 96]) text(c, 'MUSTRD', x, 64, 13, '#7a2a00');
  });
  put('exting', (c) => {
    fill(c, '#c81e1e');
    for (const x of [32, 96]) {
      fill(c, '#fff', x - 22, 40, 44, 40);
      text(c, 'FIRE', x, 52, 14, '#c81e1e');
      text(c, '(or fun)', x, 68, 13, '#333', 'VT323');
    }
  });
  put('wetsign', (c) => {
    fill(c, '#f3c51b');
    text(c, 'CAUTION', 64, 28, 22, '#111');
    text(c, 'FLOOR', 64, 62, 26, '#111');
    text(c, 'EXISTS', 64, 94, 25, '#111');
  });
  put('bag', (c) => {
    fill(c, '#c49a63');
    text(c, '1AM', 64, 54, 38, '#7a2a1c');
    text(c, 'no refunds', 64, 86, 20, '#7a2a1c', 'VT323');
  });
  put('radio', (c) => {
    fill(c, '#37424a');
    disc(c, 34, 72, 26, '#171c20');
    disc(c, 34, 72, 9, '#59656d');
    fill(c, '#f2dfae', 68, 26, 52, 26);
    fill(c, '#e2442f', 90, 26, 3, 26);
    disc(c, 80, 84, 9, '#d5cbb0');
    disc(c, 108, 84, 9, '#d5cbb0');
  });
  put('arcade', (c) => {
    fill(c, '#0a0620');
    text(c, 'PUNCH', 64, 26, 26, '#ff4fa0');
    text(c, 'THE', 64, 48, 17, '#4fe3ff');
    text(c, 'MACHINE', 64, 72, 21, '#ffe14f');
    text(c, 'INSERT FIST', 64, 108, 19, '#fff', 'VT323');
  });
  put('atm', (c) => {
    fill(c, '#1b4c8c');
    fill(c, '#0b1c30', 14, 18, 100, 58);
    text(c, 'OUT OF', 64, 38, 25, '#6be0ff', 'VT323');
    text(c, 'MONEY', 64, 58, 25, '#6be0ff', 'VT323');
    text(c, 'ATM', 64, 102, 32, '#fff');
  });
  put('ice', (c) => {
    fill(c, '#dcecf4');
    text(c, 'ICE', 64, 58, 56, '#2a86c9');
    text(c, 'and other things', 64, 100, 17, '#444', 'VT323');
  });
  put('barcode', (c) => bars(c, 0, 0, S, S));
  put('hazard', (c) => {
    fill(c, '#f3c51b');
    c.fillStyle = '#17181a';
    for (let x = -S; x < S * 2; x += 42) {
      c.beginPath();
      c.moveTo(x, S);
      c.lineTo(x + 21, S);
      c.lineTo(x + 21 + S, 0);
      c.lineTo(x + S, 0);
      c.fill();
    }
  });
  put('bat', (c) => {
    fill(c, '#d3a363');
    text(c, 'CUSTOMER SERVICE', 64, 64, 13, '#7a2a1c');
  });
  put('brick', (c) => {
    fill(c, '#8d8479');
    for (let r = 0; r < 8; r++)
      for (let x = -1; x < 4; x++) fill(c, ['#7f4a3c', '#8a5342', '#744236'][(r * 3 + x + 3) % 3], x * 36 + (r % 2) * 18 + 1, r * 16 + 1, 34, 14);
  });
  put('wall', (c) => {
    // Interior wall panel: two-tone paint, scuffed and coming away from the plaster.
    fill(c, '#bdb997');
    fill(c, '#35706a', 0, 70, S, 58);
    fill(c, '#b4583a', 0, 64, S, 6);
    fill(c, '#1b3d3a', 0, 118, S, 10);
    c.globalAlpha = 0.16;
    for (let i = 0; i < 46; i++) fill(c, i % 3 ? '#2a1c08' : '#fff', (i * 53) % S, (i * 37) % S, 1 + (i % 5), 1 + (i % 3));
    // Damp coming down from the ceiling.
    for (let i = 0; i < 15; i++) fill(c, '#4a3510', (i * 31) % S, 0, 2 + (i % 4), 9 + ((i * 17) % 40));
    c.globalAlpha = 1;
    for (const [x, y, w, h] of [[12, 78, 9, 5], [18, 82, 6, 7], [97, 92, 13, 4], [101, 96, 6, 9], [58, 110, 17, 5], [70, 20, 7, 4]]) {
      fill(c, '#7d745a', x - 1, y - 1, w + 2, h + 2);
      fill(c, '#a59a7c', x, y, w, h);
    }
    // Shoe marks.
    c.fillStyle = 'rgba(12,10,8,.5)';
    for (let i = 0; i < 9; i++) c.fillRect((i * 43) % 118, 101 + ((i * 7) % 14), 5 + (i % 6), 1);
    fill(c, 'rgba(0,0,0,.4)', 0, 0, 1, S);
  });
  put('crate', (c) => {
    fill(c, '#a87f4e');
    c.strokeStyle = '#7a5a33';
    c.lineWidth = 8;
    c.strokeRect(4, 4, 120, 120);
    text(c, 'FRAGILE', 64, 52, 22, '#5a2a18');
    text(c, 'punch gently', 64, 84, 20, '#5a2a18', 'VT323');
  });

  atlas = new THREE.CanvasTexture(cv);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 4;
  matProp = lit(new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true }), 0.8);
  matGlow = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, toneMapped: false });
}

const canvasTex = (w: number, h: number, draw: Draw) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  return t;
};

/**
 * Vinyl floor with contact shadows painted in along walls and under furniture, finer than the baked light can manage.
 */
export function floorTexture(x0: number, z0: number, w: number, d: number, blocks: [number, number, number, number][]) {
  const px = 64;
  return canvasTex(w * px, d * px, (c) => {
    const t = px / 2;
    const rnd = (k: number) => {
      const v = Math.sin(k * 12.9898) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let y = 0; y < d * 2; y++)
      for (let x = 0; x < w * 2; x++) {
        const alt = (x + y) % 2;
        const k = x * 131 + y * 17;
        const n = rnd(k);
        c.fillStyle = alt ? `hsl(${40 + n * 6} ${20 + n * 8}% ${50 + n * 12}%)` : `hsl(164 ${18 + n * 10}% ${22 + n * 7}%)`;
        c.fillRect(x * t, y * t, t, t);
        c.fillStyle = 'rgba(14,9,3,.5)';
        c.fillRect(x * t, y * t, t, 1);
        c.fillRect(x * t, y * t, 1, t);
        if (rnd(k + 5) > 0.93) {
          // A corner has gone, and there is something black underneath.
          c.fillStyle = '#1d1812';
          c.fillRect(x * t + 1, y * t + 1, 5 + n * 9, 4 + rnd(k + 6) * 6);
          c.fillRect(x * t + 1, y * t + 1, 3 + n * 4, 8 + rnd(k + 7) * 8);
        } else if (rnd(k + 8) > 0.88) {
          c.fillStyle = 'rgba(16,11,6,.7)';
          let cx = x * t + rnd(k + 9) * t;
          for (let q = 0; q < t; q++) c.fillRect((cx += (rnd(k + q * 3) - 0.5) * 2.4), y * t + q, 1, 1);
        }
      }
    // Scuffs, gum, and things nobody mopped up.
    for (let i = 0; i < 520; i++) {
      c.fillStyle = i % 4 ? 'rgba(24,14,4,.24)' : 'rgba(255,240,210,.1)';
      c.fillRect(rnd(i) * w * px, rnd(i + 900) * d * px, 1 + (i % 11), 1 + (i % 3));
    }
    for (let i = 0; i < 60; i++) disc(c, rnd(i + 50) * w * px, rnd(i + 75) * d * px, 1 + (i % 3), 'rgba(20,16,14,.7)');
    for (let i = 0; i < 17; i++) {
      const [x, y, r] = [rnd(i + 11) * w * px, rnd(i + 37) * d * px, 12 + rnd(i + 71) * 26];
      for (let q = 0; q < 6; q++) disc(c, x + (rnd(i * 7 + q) - 0.5) * r * 1.3, y + (rnd(i * 5 + q) - 0.5) * r, r * (0.4 + rnd(i + q) * 0.5), i % 3 ? 'rgba(50,28,8,.13)' : 'rgba(10,20,14,.15)');
    }
    // The way everybody walks: door to till.
    const path = c.createLinearGradient((0 - x0 - 1.1) * px, 0, (0 - x0 + 1.1) * px, 0);
    path.addColorStop(0, 'rgba(20,12,4,0)');
    path.addColorStop(0.5, 'rgba(20,12,4,.34)');
    path.addColorStop(1, 'rgba(20,12,4,0)');
    c.fillStyle = path;
    c.fillRect((0 - x0 - 1.1) * px, 0, 2.2 * px, (1.3 - z0) * px);
    c.globalCompositeOperation = 'multiply';
    c.filter = 'blur(9px)';
    for (const [bx, bz, bw, bd] of blocks) {
      c.fillStyle = 'rgba(0,8,16,.6)';
      c.fillRect((bx - bw / 2 - x0) * px - 5, (bz - bd / 2 - z0) * px - 5, bw * px + 10, bd * px + 10);
    }
    c.filter = 'none';
    c.globalCompositeOperation = 'source-over';
  });
}

/** Two tiles by two, so the bad ones do not come round every time. */
export const ceilingTexture = () => {
  const t = canvasTex(256, 256, (c) => {
    fill(c, '#8d8b75', 0, 0, 256, 256);
    for (let i = 0; i < 700; i++) fill(c, ['#7a7863', '#9c9a84', '#5f5d4c'][i % 3], (i * 41.3) % 256, (i * 73.7) % 256, 2, 2);
    // Something is leaking up there.
    for (const [x, y, r] of [[60, 74, 38], [206, 196, 15]]) {
      disc(c, x, y, r, 'rgba(74,48,12,.3)', r * 0.7);
      disc(c, x + 2, y - 2, r * 0.84, 'rgba(141,132,96,.45)', r * 0.56);
    }
    for (const k of [0, 128]) {
      fill(c, '#45453a', 0, k, 256, 4);
      fill(c, '#45453a', k, 0, 4, 256);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** Years on a wall next to a fryer: yellowed, splashed and curling. For signs once they are drawn. */
export function age(c: CanvasRenderingContext2D, w: number, h: number) {
  c.save();
  c.globalCompositeOperation = 'multiply';
  fill(c, '#d8c79c', 0, 0, w, h);
  const r = (k: number) => Math.abs(Math.sin(k * 91.7) * 4375.85) % 1;
  for (let i = 0; i < 26; i++) disc(c, r(i) * w, r(i + 40) * h, 1 + r(i + 80) ** 4 * h * 0.1, 'rgba(120,78,24,.3)');
  for (let i = 0; i < 9; i++) fill(c, 'rgba(96,64,24,.3)', r(i + 9) * w, r(i + 19) * h * 0.4, 2 + (i % 3), h * (0.1 + r(i + 29) * 0.4));
  const edge = c.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, 'rgba(60,36,10,.5)');
  edge.addColorStop(0.18, 'rgba(60,36,10,0)');
  edge.addColorStop(0.8, 'rgba(60,36,10,0)');
  edge.addColorStop(1, 'rgba(40,24,8,.6)');
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
  c.restore();
}

export const asphaltTexture = () => {
  const t = canvasTex(128, 128, (c) => {
    fill(c, '#30333a');
    for (let i = 0; i < 500; i++) fill(c, ['#272a30', '#3b3f47', '#454a52'][i % 3], (i * 57.3) % S, (i * 91.7) % S, 2, 2);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
