import { expect, it } from 'vitest';
import { Nav } from '../src/world/nav';

it('walks around a wall, and through it once it has a hole', () => {
  const nav = new Nav();
  let solid = true;
  nav.add({ x: 0, z: 0, w: 6, d: 0.3, solid: () => solid });
  const round = nav.path({ x: 0, z: -2 }, { x: 0, z: 2 })!;
  expect(round.some((p) => Math.abs(p.x) > 3)).toBe(true);
  solid = false;
  nav.dirty = true;
  const through = nav.path({ x: 0, z: -2 }, { x: 0, z: 2 })!;
  expect(through.every((p) => Math.abs(p.x) < 0.5)).toBe(true);
});
it('says so when there is no way in', () => {
  const nav = new Nav();
  for (const [x, z, w, d] of [[0, -2, 4.4, 0.4], [0, 2, 4.4, 0.4], [-2, 0, 0.4, 4.4], [2, 0, 0.4, 4.4]]) nav.add({ x, z, w, d });
  expect(nav.path({ x: 0, z: -6 }, { x: 0, z: 0 })).toBeNull();
});
it('slides along a counter instead of stopping or passing through', () => {
  const nav = new Nav();
  nav.add({ x: 0, z: 0, w: 4, d: 0.6 });
  let p = { x: -1, z: 1 };
  for (let i = 0; i < 60; i++) p = nav.slide(p.x, p.z, 0.02, -0.04, 0.2);
  expect(p.z).toBeGreaterThan(0.49);
  expect(p.x).toBeGreaterThan(0);
});
