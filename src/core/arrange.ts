/** A label as the player sees it: middle and half size. `a` runs to the right, `y` runs up. */
export interface Box {
  a: number;
  y: number;
  w: number;
  h: number;
}
export const GAP = 0.03;

export const overlaps = (p: Box, q: Box, gap = 0) => Math.abs(p.a - q.a) < p.w + q.w + gap && Math.abs(p.y - q.y) < p.h + q.h + gap;

/**
 * The nearest place to `b` that is clear of everything in `taken`. Prefers to stay inside `view`, and close to `was`
 * (where it sat last frame) so labels do not flip back and forth. Null when there is no clear spot in view.
 */
export function arrange(b: Box, taken: Box[], view: Box, was: { a: number; y: number } | null): { a: number; y: number } | null {
  // The best spot is always either home, or pressed up against something already there.
  const as = [b.a];
  const ys = [b.y];
  for (const t of taken) {
    const w = t.w + b.w + GAP * 1.01;
    const h = t.h + b.h + GAP * 1.01;
    as.push(t.a - w, t.a + w);
    ys.push(t.y - h, t.y + h);
  }
  let best: { a: number; y: number } | null = null;
  let cost = Infinity;
  for (const a of as)
    for (const y of ys) {
      const at = { a, y, w: b.w, h: b.h };
      const out = Math.max(0, Math.abs(a - view.a) - view.w) + Math.max(0, Math.abs(y - view.y) - view.h);
      const home = a === b.a && y === b.y;
      // Someone behind the player may talk behind the player, but nobody gets pushed out of sight.
      if (out > 0 && !home) continue;
      // Up and down read as "still theirs" further than sideways does.
      const k = Math.abs(a - b.a) * 1.4 + Math.abs(y - b.y) * (y < b.y ? 1.3 : 1) + (was ? Math.hypot(a - was.a, y - was.y) * 0.35 : 0);
      if (k >= cost || taken.some((t) => overlaps(at, t, GAP))) continue;
      cost = k;
      best = { a, y };
    }
  return best;
}
