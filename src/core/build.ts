import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Paint = number | [number, number];
export type UvRect = [number, number, number, number];

const _c = new THREE.Color();
const _c2 = new THREE.Color();

/** Flat (or bottom-to-top gradient) vertex colour. Also strips the index so any geometry can be merged. */
export function paint(geo: THREE.BufferGeometry, color: Paint, uv?: UvRect | null): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo;
  const pos = out.attributes.position;
  const n = pos.count;
  const c = new Float32Array(n * 3);
  if (Array.isArray(color)) {
    out.computeBoundingBox();
    const { min, max } = out.boundingBox!;
    const h = Math.max(1e-5, max.y - min.y);
    for (let i = 0; i < n; i++) {
      _c.setHex(color[0]).lerp(_c2.setHex(color[1]), (pos.getY(i) - min.y) / h);
      c.set([_c.r, _c.g, _c.b], i * 3);
    }
  } else {
    _c.setHex(color);
    for (let i = 0; i < n; i++) c.set([_c.r, _c.g, _c.b], i * 3);
  }
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const u = out.attributes.uv;
  if (uv) {
    for (let i = 0; i < n; i++) u.setXY(i, uv[0] + u.getX(i) * (uv[2] - uv[0]), uv[1] + u.getY(i) * (uv[3] - uv[1]));
  } else if (uv === undefined) {
    // Points at the atlas's plain white tile (top-left texel block).
    for (let i = 0; i < n; i++) u.setXY(i, 0.005, 0.995);
  }
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) out.deleteAttribute(k);
  return out;
}

export function at(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  return geo.translate(x, y, z);
}

export const box = (w: number, h: number, d: number, color: Paint, bevel = 0, uv?: UvRect | null) =>
  paint(bevel > 0 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(bevel, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d), color, uv);
export const cyl = (rt: number, rb: number, h: number, color: Paint, seg = 12, uv?: UvRect | null) =>
  paint(new THREE.CylinderGeometry(rt, rb, h, seg), color, uv);
export const ball = (r: number, color: Paint, sx = 1, sy = 1, sz = 1, seg = 10) =>
  paint(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)).scale(sx, sy, sz), color);
export const torus = (r: number, t: number, color: Paint, seg = 14) => paint(new THREE.TorusGeometry(r, t, 6, seg), color);

export function merge(...list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)));
  if (!m) throw new Error('merge failed: mismatched attributes');
  list.forEach((x) => x.dispose());
  m.computeBoundingSphere();
  return m;
}
