import type { Rect } from './layout';

export interface Pt {
  x: number;
  z: number;
}
export interface Block extends Rect {
  /** Walkable when this returns false, e.g. a wall with a hole in it or a toppled shelf. */
  solid?: () => boolean;
}

const CELL = 0.25;
const X0 = -13;
const Z0 = -16;
const W = 104;
const H = 92;

/** Grid A* over the store and car park, plus the player's own circle-vs-box collision. */
export class Nav {
  blocks: Block[] = [];
  private grid = new Uint8Array(W * H);
  dirty = true;

  add(b: Block) {
    this.blocks.push(b);
    this.dirty = true;
    return b;
  }

  private bake(radius = 0.2) {
    this.grid.fill(0);
    for (const b of this.blocks) {
      if (b.solid && !b.solid()) continue;
      const x0 = Math.max(0, Math.ceil((b.x - b.w / 2 - radius - X0) / CELL));
      const x1 = Math.min(W - 1, Math.floor((b.x + b.w / 2 + radius - X0) / CELL));
      const z0 = Math.max(0, Math.ceil((b.z - b.d / 2 - radius - Z0) / CELL));
      const z1 = Math.min(H - 1, Math.floor((b.z + b.d / 2 + radius - Z0) / CELL));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.grid[z * W + x] = 1;
    }
    this.dirty = false;
  }

  private cell(p: Pt): number {
    const x = Math.min(W - 1, Math.max(0, Math.round((p.x - X0) / CELL)));
    const z = Math.min(H - 1, Math.max(0, Math.round((p.z - Z0) / CELL)));
    if (!this.grid[z * W + x]) return z * W + x;
    // Standing inside a blocked cell (shoved against a shelf): use the closest open one.
    let best = -1;
    let bd = 1e9;
    for (let dz = -4; dz <= 4; dz++)
      for (let dx = -4; dx <= 4; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        if (cx < 0 || cz < 0 || cx >= W || cz >= H || this.grid[cz * W + cx]) continue;
        const d = (X0 + cx * CELL - p.x) ** 2 + (Z0 + cz * CELL - p.z) ** 2;
        if (d < bd) {
          bd = d;
          best = cz * W + cx;
        }
      }
    return best;
  }

  /** Waypoints from a to b, or null when there is no way through (for example into the counter pit). */
  path(a: Pt, b: Pt): Pt[] | null {
    if (this.dirty) this.bake();
    const s = this.cell(a);
    const e = this.cell(b);
    if (s < 0 || e < 0) return null;
    if (s === e) return [{ x: b.x, z: b.z }];
    const gs = new Float32Array(W * H).fill(1e9);
    const from = new Int32Array(W * H).fill(-1);
    const heap: [number, number][] = [[0, s]];
    const ex = e % W;
    const ez = Math.floor(e / W);
    gs[s] = 0;
    const h = (i: number) => {
      const dx = Math.abs((i % W) - ex);
      const dz = Math.abs(Math.floor(i / W) - ez);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    while (heap.length) {
      const [f, i] = pop(heap);
      if (i === e) break;
      if (f > gs[i] + h(i) + 1e-4) continue;
      const x = i % W;
      const z = (i / W) | 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = x + dx;
          const nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
          const j = nz * W + nx;
          if (this.grid[j]) continue;
          if (dx && dz && (this.grid[z * W + nx] || this.grid[nz * W + x])) continue;
          const c = gs[i] + (dx && dz ? 1.414 : 1);
          if (c < gs[j] - 1e-5) {
            gs[j] = c;
            from[j] = i;
            push(heap, [c + h(j), j]);
          }
        }
    }
    if (from[e] < 0) return null;
    const cells: Pt[] = [];
    for (let i = e; i !== s && i >= 0; i = from[i]) cells.push({ x: X0 + (i % W) * CELL, z: Z0 + ((i / W) | 0) * CELL });
    cells.reverse();
    // String-pull: drop waypoints we can see past.
    const out: Pt[] = [];
    let cur: Pt = a;
    let k = 0;
    while (k < cells.length) {
      let far = k;
      for (let j = cells.length - 1; j > k; j--)
        if (this.clear(cur, cells[j])) {
          far = j;
          break;
        }
      out.push((cur = cells[far]));
      k = far + 1;
    }
    out.push({ x: b.x, z: b.z });
    return out;
  }

  private clear(a: Pt, b: Pt) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(d / 0.12);
    for (let i = 1; i <= n; i++) {
      const x = Math.round((a.x + ((b.x - a.x) * i) / n - X0) / CELL);
      const z = Math.round((a.z + ((b.z - a.z) * i) / n - Z0) / CELL);
      if (this.grid[z * W + x]) return false;
    }
    return true;
  }

  /**
   * Slides a circle from one point toward another. A move that takes you out of something you are already
   * inside is always allowed, so leaning over the counter in room-scale never traps you.
   */
  slide(x: number, z: number, dx: number, dz: number, r: number): Pt {
    const depth = (px: number, pz: number) => {
      let m = 0;
      for (const b of this.blocks) {
        const ox = b.w / 2 + r - Math.abs(px - b.x);
        const oz = b.d / 2 + r - Math.abs(pz - b.z);
        if (ox > 0 && oz > 0 && (!b.solid || b.solid())) m = Math.max(m, Math.min(ox, oz));
      }
      return m;
    };
    const d0 = depth(x, z);
    if (depth(x + dx, z + dz) <= d0) return { x: x + dx, z: z + dz };
    if (depth(x + dx, z) <= d0) return { x: x + dx, z };
    if (depth(x, z + dz) <= d0) return { x, z: z + dz };
    return { x, z };
  }
}

function push(h: [number, number][], v: [number, number]) {
  let i = h.push(v) - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p][0] <= h[i][0]) break;
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
  }
}
function pop(h: [number, number][]): [number, number] {
  const top = h[0];
  const last = h.pop()!;
  if (h.length) {
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      let m = i;
      if (l < h.length && h[l][0] < h[m][0]) m = l;
      if (l + 1 < h.length && h[l + 1][0] < h[m][0]) m = l + 1;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
  return top;
}
