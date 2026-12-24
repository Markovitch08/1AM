import * as THREE from 'three';
import { FILTH, GRIME, GRIME_BANDS, GRIME_FRAGMENT, GRIME_FRAGMENT_HEAD, GRIME_VERTEX, GRIME_VERTEX_HEAD } from './grime';
import { COOLER, COUNTERS, GONDOLAS, LAMPS, TOP } from './layout';

/**
 * The shop's lighting, worked out once at start-up and kept in a small 3D texture.
 *
 * Each cell holds how much light reaches it from four groups of lamps, one per colour channel, with shelves and
 * counters casting shadows. Materials passed through `lit` look up the cell they are standing in, so walls, stock
 * and people all sit in the same pools of light for the price of one texture read. The groups are coloured and
 * dimmed while the game runs, which is how the lights can flicker without working any of it out again.
 */
const CELL = 0.35;
const MIN = [-6.3, 0, -9.1] as const;
const NX = 36;
const NY = 9;
const NZ = 40;
const SIZE = [NX * CELL, NY * CELL, NZ * CELL] as const;

type Slab = [number, number, number, number, number, number];
const slab = (x: number, y: number, z: number, w: number, h: number, d: number): Slab => [x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2];

function blockers(): Slab[] {
  const out: Slab[] = Object.values(COUNTERS).map((r) => slab(r.x, TOP / 2, r.z, r.w, TOP, r.d));
  for (const r of GONDOLAS) {
    out.push(slab(r.x, 0.1, r.z, r.w, 0.2, r.d), slab(r.x, 0.8, r.z, 0.05, 1.25, r.d));
    for (const y of [0.565, 0.945]) out.push(slab(r.x, y, r.z, r.w, 0.03, r.d));
  }
  out.push(slab(COOLER.x - 0.05, 1.1, COOLER.z, COOLER.w - 0.1, 2.2, COOLER.d));
  // Front wall below and above the windows.
  out.push(slab(0, 0.2, -5, 11, 0.4, 0.2), slab(0, 2.65, -5, 11, 0.7, 0.2));
  return out;
}

/** Does anything stand between two points? */
function blocked(bs: Slab[], ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const o = [ax, ay, az];
  const d = [bx - ax, by - ay, bz - az];
  for (const b of bs) {
    let t0 = 0.02;
    let t1 = 0.98;
    for (let k = 0; k < 3 && t0 < t1; k++) {
      if (Math.abs(d[k]) < 1e-6) {
        if (o[k] < b[k] || o[k] > b[k + 3]) t1 = -1;
        continue;
      }
      const p = (b[k] - o[k]) / d[k];
      const q = (b[k + 3] - o[k]) / d[k];
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 < t1) return true;
  }
  return false;
}

interface Lamp {
  ch: number;
  at: [number, number, number];
  power: number;
  /** Which way it mostly shines, and how much leaks out the other way. */
  dir: [number, number, number];
  leak: number;
}
function lamps(): Lamp[] {
  const out: Lamp[] = [];
  for (const [x, z] of LAMPS) for (const k of [-0.42, 0, 0.42]) out.push({ ch: 0, at: [x + k, 2.86, z], power: 0.62, dir: [0, -1, 0], leak: 0.1 });
  for (const y of [0.45, 0.95, 1.7]) for (const k of [-1.35, -0.45, 0.45, 1.35]) out.push({ ch: 1, at: [COOLER.x + 0.42, y, COOLER.z + k], power: 0.13, dir: [1, 0, 0], leak: 0.05 });
  out.push({ ch: 2, at: [-1.6, 1.85, -4.8], power: 0.85, dir: [0, 0, 1], leak: 1 }, { ch: 2, at: [0, 2.5, -4.8], power: 0.5, dir: [0, 0, 1], leak: 1 });
  for (const x of [-1.3, 0, 1.3]) out.push({ ch: 3, at: [x, 2.35, 2.9], power: 0.42, dir: [0, -0.9, 0.43], leak: 0.12 });
  return out;
}

/** Fills the grid: four values per cell. Exported so tests can look at it without a browser. */
export function bakeLight(): Float32Array {
  const bs = blockers();
  const ls = lamps();
  const n = NX * NY * NZ;
  const direct = new Float32Array(n * 4);
  const open = new Uint8Array(n);
  const at = (x: number, y: number, z: number) => x + NX * (y + NY * z);
  for (let z = 0; z < NZ; z++)
    for (let y = 0; y < NY; y++)
      for (let x = 0; x < NX; x++) {
        const px = MIN[0] + (x + 0.5) * CELL;
        const py = MIN[1] + (y + 0.5) * CELL;
        const pz = MIN[2] + (z + 0.5) * CELL;
        if (Math.abs(px) > 5.6 || pz > 4.05 || bs.some((b) => px > b[0] && px < b[3] && py > b[1] && py < b[4] && pz > b[2] && pz < b[5])) continue;
        const i = at(x, y, z);
        open[i] = 1;
        for (const l of ls) {
          const dx = px - l.at[0];
          const dy = py - l.at[1];
          const dz = pz - l.at[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          const cos = (dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / Math.sqrt(d2 || 1);
          const e = (l.power * (l.leak + (1 - l.leak) * Math.max(0, cos))) / (d2 + 0.35);
          if (e < 0.004 || blocked(bs, px, py, pz, ...l.at)) continue;
          direct[i * 4 + l.ch] += e;
        }
      }
  /** Average over the open cells around each one. */
  const blur = (src: Float32Array, r: number, holesOnly: boolean) => {
    const out = src.slice();
    for (let z = 0; z < NZ; z++)
      for (let y = 0; y < NY; y++)
        for (let x = 0; x < NX; x++) {
          const i = at(x, y, z);
          if (holesOnly && open[i]) continue;
          const sum = [0, 0, 0, 0];
          let c = 0;
          for (let k = Math.max(0, z - r); k <= Math.min(NZ - 1, z + r); k++)
            for (let j = Math.max(0, y - r); j <= Math.min(NY - 1, y + r); j++)
              for (let h = Math.max(0, x - r); h <= Math.min(NX - 1, x + r); h++) {
                const m = at(h, j, k);
                if (!open[m]) continue;
                c++;
                for (let q = 0; q < 4; q++) sum[q] += src[m * 4 + q];
              }
          for (let q = 0; q < 4; q++) out[i * 4 + q] = c ? sum[q] / c : 0;
        }
    return out;
  };
  // Light that has bounced around a bit reaches everywhere, softly.
  const bounce = blur(direct, 3, false);
  for (let i = 0; i < direct.length; i++) direct[i] += bounce[i] * 0.3;
  // Cells inside solid things borrow from their neighbours, so nothing leaks black at the edges.
  const out = blur(direct, 1, true);
  // Beyond the grid is night: the outermost cells are what everything further away reads.
  for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) if (x === 0 || x === NX - 1 || z === 0 || z === NZ - 1) out.fill(0, at(x, y, z) * 4, at(x, y, z) * 4 + 4);
  return out;
}
/** What the grid says at a point in the shop. */
export function lightAt(grid: Float32Array, x: number, y: number, z: number): number[] {
  const c = [x, y, z].map((v, k) => Math.floor((v - MIN[k]) / CELL));
  const i = (c[0] + NX * (c[1] + NY * c[2])) * 4;
  return Array.from(grid.slice(i, i + 4));
}

/** Lamp colour times brightness for each group: ceiling tubes, drinks cooler, neon, kitchen. */
export const glow = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
const uniforms = {
  lvMap: { value: null as THREE.Data3DTexture | null },
  lvMin: { value: new THREE.Vector3(...MIN) },
  lvInv: { value: new THREE.Vector3(1 / SIZE[0], 1 / SIZE[1], 1 / SIZE[2]) },
  lvGlow: { value: glow },
  gMap: GRIME,
  gFilth: FILTH,
};

export function initLight() {
  const grid = bakeLight();
  const half = new Uint16Array(grid.length);
  for (let i = 0; i < grid.length; i++) half[i] = THREE.DataUtils.toHalfFloat(grid[i]);
  const t = new THREE.Data3DTexture(half, NX, NY, NZ);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  uniforms.lvMap.value = t;
}

/**
 * Make a Lambert material read the baked light. Clones do not inherit this: pass each one through.
 * `grime` is how filthy it is, from 0 (left alone) to 1.
 */
export function lit<T extends THREE.MeshLambertMaterial>(m: T, grime = 0): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 lvMin;\nuniform vec3 lvInv;\nvarying vec3 vLv;').replace(
      '#include <project_vertex>',
      /* glsl */ `#include <project_vertex>
      {
        vec4 lvP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lvP = instanceMatrix * lvP;
        #endif
        lvP = modelMatrix * lvP;
        // Look a little way out from the surface: sides facing a lamp come out brighter than sides facing away.
        vLv = (lvP.xyz + inverseTransformDirection(normalize(transformedNormal), viewMatrix) * 0.24 - lvMin) * lvInv;
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler3D lvMap;\nuniform vec3 lvGlow[4];\nvarying vec3 vLv;').replace(
      '#include <lights_fragment_begin>',
      /* glsl */ `#include <lights_fragment_begin>
      {
        vec4 lv = texture(lvMap, vLv);
        irradiance += lvGlow[0] * lv.r + lvGlow[1] * lv.g + lvGlow[2] * lv.b + lvGlow[3] * lv.a;
      }`,
    );
    if (!grime) return;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${GRIME_VERTEX_HEAD}`).replace('#include <project_vertex>', `#include <project_vertex>${GRIME_VERTEX}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n#define GRIME ${grime.toFixed(2)}\nuniform vec3 lvInv;${GRIME_FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${GRIME_FRAGMENT}`)
      .replace('#include <opaque_fragment>', `${GRIME_BANDS}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `lit${grime}`;
  return m;
}
