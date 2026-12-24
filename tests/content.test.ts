import { describe, expect, it } from 'vitest';
import { DISGUISES, MONSTERS } from '../src/game/monsters';
import { LAST, tuning } from '../src/game/difficulty';
import { NIGHTS } from '../src/game/nights';
import { RECIPES } from '../src/game/orders';
import { byId, linesOf, PEOPLE, STRANGERS, type Lines } from '../src/game/people';
import { better, blank, parse } from '../src/game/save';

const ids = new Set(PEOPLE.map((p) => p.id));

describe('nights', () => {
  it.each(NIGHTS.map((n, i) => [i + 1, n] as const))('night %i only uses things that exist', (_i, n) => {
    for (const b of n.beats) {
      if (b.t === 'person' && b.id !== 'stranger') expect(ids).toContain(b.id);
      if (b.t === 'impostor') expect(MONSTERS).toHaveProperty(b.as);
      if (b.t === 'raid') for (const m of b.pack) expect(MONSTERS).toHaveProperty(m);
      if (b.t === 'impostor' && b.copy) expect(ids).toContain(b.copy);
      if (b.t === 'person' || b.t === 'impostor') {
        for (const f of b.food ?? []) expect(RECIPES).toHaveProperty(f);
        expect(b.products + (b.food?.length ?? 0)).toBeGreaterThan(0);
      }
    }
    expect(n.beats.filter((b) => b.t === 'oneam')).toHaveLength(1);
  });
  it('every monster type turns up somewhere', () => {
    const met = new Set(NIGHTS.flatMap((n) => n.beats).flatMap((b) => (b.t === 'impostor' ? [b.as] : b.t === 'raid' ? b.pack : b.t === 'boss' ? ['boss'] : [])));
    expect([...met].sort()).toEqual(Object.keys(MONSTERS).sort());
  });
});

describe('difficulty', () => {
  const nights = Array.from({ length: LAST + 1 }, (_, n) => n);
  it('covers every night', () => expect(NIGHTS).toHaveLength(LAST + 1));
  it('leaves the first normal night alone', () => {
    expect(tuning(0, false)).toMatchObject({ walkIns: 0, sly: 0, vault: 1, cooldown: 1, feint: 0, pack: 0, extra: 0, robbed: 0, dmg: 1 });
  });
  it.each([false, true])('never gets easier from one night to the next (hard: %s)', (hard) => {
    for (const n of nights.slice(1)) {
      const [a, b] = [tuning(n - 1, hard), tuning(n, hard)];
      for (const k of ['walkIns', 'sly', 'feint', 'pack', 'extra', 'robbed', 'dmg'] as const) expect(b[k], k).toBeGreaterThanOrEqual(a[k]);
      for (const k of ['patience', 'vault', 'cooldown', 'heal', 'downs'] as const) expect(b[k], k).toBeLessThanOrEqual(a[k]);
    }
  });
  it.each(nights)('hard is harder in every way on night index %i', (n) => {
    const [a, b] = [tuning(n, false), tuning(n, true)];
    for (const k of ['walkIns', 'sly', 'feint', 'pack', 'extra', 'robbed', 'dmg', 'healDelay'] as const) expect(b[k], k).toBeGreaterThan(a[k]);
    for (const k of ['patience', 'vault', 'cooldown', 'turns', 'heal', 'downs'] as const) expect(b[k], k).toBeLessThan(a[k]);
    expect(b.rush[1]).toBeLessThan(a.rush[1]);
  });
  it('stays in range for any sandbox heat', () => {
    for (const x of [-1, 0.4, 3.7, 99]) for (const v of Object.values(tuning(x, true)).flat()) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('people', () => {
  it('strangers are nobody we know, and can be looked up', () => {
    const all = [...PEOPLE, ...STRANGERS];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.name)).size).toBe(all.length);
    for (const p of all) expect(byId(p.id)).toBe(p);
  });
  it('everyone has something to say about everything', () => {
    const keys: (keyof Lines)[] = ['greet', 'wait', 'happy', 'meh', 'bad', 'ow', 'stop', 'fight', 'taunt', 'grudge', 'walkout', 'witness'];
    for (const p of [...PEOPLE, ...STRANGERS]) for (const k of keys) expect(linesOf(p, k).length, `${p.id} ${k}`).toBeGreaterThan(0);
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
    const s = { night: 3, grades: ['A', null, 'C'], grudges: { doug: 2 }, met: ['ghoul'], best: 41.5, known: { scan: 2 }, hard: true, hardGrades: [null, 'B'] };
    expect(parse(JSON.stringify(s), 7)).toEqual(s);
    // Saves from before hard mode and the guide existed.
    expect(parse('{"night":3,"grades":["A"]}', 7)).toMatchObject({ hard: false, hardGrades: [], grades: ['A'] });
    expect(parse('{"night":3}', 7).known).toEqual({});
  });
  it('keeps the better grade', () => {
    expect(better('A', 'B')).toBe('A');
    expect(better('A', 'S')).toBe('S');
    expect(better(null, 'F')).toBe('F');
  });
});
