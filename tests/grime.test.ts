import { describe, expect, it } from 'vitest';
import { bakeGrime } from '../src/world/grime';

describe('grime', () => {
  const px = bakeGrime();
  const N = Math.sqrt(px.length / 4);
  const at = (x: number, y: number, c: number) => px[(((y + N) % N) * N + ((x + N) % N)) * 4 + c];
  it('is dirty in places and clean in others', () => {
    const blot = Array.from({ length: N * N }, (_, i) => px[i * 4]).sort((a, b) => a - b);
    expect(blot[Math.floor(blot.length * 0.95)] - blot[Math.floor(blot.length * 0.05)]).toBeGreaterThan(60);
  });
  it('repeats without a seam', () => {
    // The step across the edge is no bigger than steps anywhere else.
    let edge = 0;
    let inside = 0;
    for (let y = 0; y < N; y++) {
      edge += Math.abs(at(N - 1, y, 0) - at(0, y, 0)) + Math.abs(at(y, N - 1, 0) - at(y, 0, 0));
      inside += Math.abs(at(60, y, 0) - at(61, y, 0)) + Math.abs(at(y, 60, 0) - at(y, 61, 0));
    }
    expect(edge).toBeLessThan(inside * 1.7);
  });
});
