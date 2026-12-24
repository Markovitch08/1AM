import { describe, expect, it } from 'vitest';
import { DISGUISES, MONSTERS } from '../src/game/monsters';
import { NIGHTS } from '../src/game/nights';
import { RECIPES } from '../src/game/orders';
import { linesOf, PEOPLE, type Lines } from '../src/game/people';
import { better, blank, parse } from '../src/game/save';

const ids = new Set(PEOPLE.map((p) => p.id));

describe('nights', () => {
  it.each(NIGHTS.map((n, i) => [i + 1, n] as const))('night %i only uses things that exist', (_i, n) => {
    for (const b of n.beats) {
      if (b.t === 'person') expect(ids).toContain(b.id);
      if (b.t === 'impostor' || b.t === 'raid') expect(MONSTERS).toHaveProperty(b.as);
      if (b.t === 'impostor' && b.copy) expect(ids).toContain(b.copy);
      if (b.t === 'person' || b.t === 'impostor') {
        for (const f of b.food ?? []) expect(RECIPES).toHaveProperty(f);
        expect(b.products + (b.food?.length ?? 0)).toBeGreaterThan(0);
      }
    }
    expect(n.beats.filter((b) => b.t === 'oneam')).toHaveLength(1);
  });
  it('every monster type turns up somewhere', () => {
    const met = new Set(NIGHTS.flatMap((n) => n.beats).flatMap((b) => (b.t === 'impostor' || b.t === 'raid' ? [b.as] : b.t === 'boss' ? ['boss'] : [])));
    expect([...met].sort()).toEqual(Object.keys(MONSTERS).sort());
  });
});

describe('people', () => {
  it('everyone has something to say about everything', () => {
    const keys: (keyof Lines)[] = ['greet', 'wait', 'happy', 'meh', 'bad', 'ow', 'stop', 'fight', 'taunt', 'grudge', 'walkout', 'witness'];
    for (const p of PEOPLE) for (const k of keys) expect(linesOf(p, k).length, `${p.id} ${k}`).toBeGreaterThan(0);
  });
  it('disguises have greetings and slips', () => {
    for (const d of DISGUISES) expect(Math.min(d.greet.length, d.slip.length)).toBeGreaterThan(0);
  });
});

describe('save', () => {
  it('survives rubbish', () => {
    for (const raw of [null, '', '{', 'null', '[]', '"x"', '{"night":"9","grades":3,"grudges":null,"met":[1]}']) expect(parse(raw, 7)).toEqual(blank());
  });
  it('clamps the unlocked night and round-trips', () => {
    expect(parse('{"night":99}', 7).night).toBe(6);
    const s = { night: 3, grades: ['A', null, 'C'], grudges: { doug: 2 }, met: ['ghoul'], best: 41.5, known: { scan: 2 } };
    expect(parse(JSON.stringify(s), 7)).toEqual(s);
    // Saves from before the guide existed.
    expect(parse('{"night":3}', 7).known).toEqual({});
  });
  it('keeps the better grade', () => {
    expect(better('A', 'B')).toBe('A');
    expect(better('A', 'S')).toBe('S');
    expect(better(null, 'F')).toBe('F');
  });
});
