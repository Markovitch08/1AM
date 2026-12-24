import * as THREE from 'three';

/**
 * Dirt, laid over everything in the shop by the surface shader in `light.ts`.
 *
 * One small repeating picture holds it all: blotches in red, grit in green, drips and scratches in blue. It is stuck to
 * the surface rather than the screen, so it stays put when a head or a box moves and both eyes agree on where it is.
 */
export const GRIME = { value: null as THREE.DataTexture | null };
/** How much of it shows, 0 to 1. The shop is merely neglected until one o'clock. */
export const FILTH = { value: 0 };
const N = 128;

/** Smooth noise that repeats every `cells` cells. */
function noise(cells: number, seed: number) {
  const v = (x: number, y: number) => {
    const s = Math.sin((((x % cells) + cells) % cells) * 127.1 + (((y % cells) + cells) % cells) * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const fx = (x / N) * cells;
    const fy = (y / N) * cells;
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
    const [tx, ty] = [ease(fx - ix), ease(fy - iy)];
    const a = v(ix, iy) * (1 - tx) + v(ix + 1, iy) * tx;
    const b = v(ix, iy + 1) * (1 - tx) + v(ix + 1, iy + 1) * tx;
    return a * (1 - ty) + b * ty;
  };
}

/** Exported so tests can look at it without a browser. Four bytes a texel, `N` texels square. */
export function bakeGrime(): Uint8Array<ArrayBuffer> {
  const big = [noise(4, 1), noise(9, 2), noise(21, 3), noise(50, 4)];
  const grit = noise(N, 5);
  const streak = noise(43, 6);
  const run = noise(5, 7);
  const out = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const blot = big[0](x, y) * 0.42 + big[1](x, y) * 0.28 + big[2](x, y) * 0.18 + big[3](x, y) * 0.12;
      // Drips: narrow across, long up and down, and only in places.
      const drip = Math.max(0, streak(x, y * 0.06) - 0.62) * 2.6 * run(x, y);
      const i = (y * N + x) * 4;
      out[i] = blot * 255;
      out[i + 1] = grit(x, y) * 255;
      out[i + 2] = Math.min(1, drip) * 255;
      out[i + 3] = 255;
    }
  return out;
}

export function initGrime() {
  const t = new THREE.DataTexture(bakeGrime(), N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  GRIME.value = t;
}

export const GRIME_VERTEX_HEAD = /* glsl */ `
varying vec3 vGp;
varying vec3 vGn;`;
export const GRIME_VERTEX = /* glsl */ `
  vGp = position;
  #ifdef USE_INSTANCING
    // Two of the same thing are not dirty in the same places.
    vGp += fract(float(gl_InstanceID) * vec3(0.371, 0.539, 0.713)) * 3.0;
  #endif
  vGn = normal;`;
export const GRIME_FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D gMap;
uniform float gFilth;
varying vec3 vGp;
varying vec3 vGn;
float gGrit = 0.5;`;
/** After the surface has its colour: wash it out, stain it, scuff it. */
export const GRIME_FRAGMENT = /* glsl */ `
  {
    vec3 n = abs(vGn);
    bool flat_ = n.y > max(n.x, n.z);
    vec2 u = flat_ ? vGp.xz : n.x > n.z ? vGp.zy : vGp.xy;
    vec3 near = texture2D(gMap, u * 0.9).rgb;
    vec3 far = texture2D(gMap, u * 0.23 + 0.37).rgb;
    gGrit = near.g;
    // Feet, mops and time: the lower down a wall, the worse it gets.
    float low = flat_ ? 0.0 : smoothstep(0.75, 0.0, vLv.y / lvInv.y);
    float dirt = smoothstep(0.46, 0.74, near.r * 0.55 + far.r * 0.5 + low * 0.2);
    float drip = flat_ ? 0.0 : near.b * 0.7 + far.b * 0.5;
    vec3 c = diffuseColor.rgb;
    float much = GRIME * mix(0.3, 1.1, gFilth);
    c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, mix(0.95, 0.8, gFilth)) * mix(vec3(0.97, 0.95, 0.9), vec3(0.9, 0.86, 0.76), gFilth);
    c *= 1.0 - much * dirt * vec3(0.66, 0.74, 0.86);
    c *= 1.0 - much * min(1.0, drip) * vec3(0.4, 0.56, 0.74);
    c *= 0.92 + 0.14 * near.g;
    diffuseColor.rgb = c;
  }`;
/** Fewer shades than there should be, broken up by the grit: the look of an old console without its shimmer. */
export const GRIME_BANDS = /* glsl */ `
  {
    vec3 q = sqrt(max(outgoingLight, 0.0)) * 22.0;
    q = floor(q + 0.2 + gGrit * 0.6) / 22.0;
    outgoingLight = q * q;
  }`;
