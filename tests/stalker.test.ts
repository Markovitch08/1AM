import { describe, expect, it } from 'vitest';
import { CREEP, Stalker, type Haunt } from '../src/game/stalker';

const run = (s: Stalker, secs: number, rate: number, watched: Haunt | 0, full = false) => {
  const moves: string[] = [];
  for (let t = 0; t < secs; t += 0.05) {
    const m = s.update(0.05, rate, watched, full);
    if (m) moves.push(m);
    if (m === 'gone' || m === 'in') break;
  }
  return moves;
};
const near = (at: Haunt = 1) => {
  const s = new Stalker(() => (at === 1 ? 0 : 0.9));
  s.reset(0);
  s.update(0.05, 1, 0);
  return s;
};

describe('the thing on the cameras', () => {
  it('comes all the way in when nobody looks, one step at a time', () => {
    const s = near();
    expect(run(s, CREEP + 1, 1, 0)).toEqual(['step', 'step', 'step', 'in']);
    expect(s.at).toBeNull();
  });
  it('is only stopped by the camera it is on', () => {
    expect(run(near(1), CREEP + 1, 1, 2).at(-1)).toBe('in');
    expect(run(near(2), CREEP + 1, 1, 2)).toEqual(['gone']);
  });
  it('waits at the door while there is no room, and stays away on early nights', () => {
    const s = near();
    expect(run(s, CREEP * 2, 1, 0, true)).toEqual(['step', 'step', 'step']);
    expect(s.at).toBe(1);
    const early = new Stalker();
    early.reset(0);
    expect(run(early, 200, 0, 0)).toEqual([]);
  });
});
