import { readFileSync } from 'node:fs';
import { arrange, overlaps, type Box } from '../src/core/arrange';
import { bakeLight, lightAt } from '../src/world/light';
import { describe, expect, it } from 'vitest';
import { DISGUISES, MONSTERS, TRENCH_DISGUISE } from '../src/game/monsters';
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
  it('goes easy on the first normal night', () => {
    expect(tuning(0, false)).toMatchObject({ walkIns: 0, sly: 0, vault: 1, cooldown: 1, feint: 0, brawl: 0.3, pack: 0, extra: 0, robbed: 0, dmg: 1 });
  });
  it.each([false, true])('never gets easier from one night to the next (hard: %s)', (hard) => {
    for (const n of nights.slice(1)) {
      const [a, b] = [tuning(n - 1, hard), tuning(n, hard)];
      for (const k of ['walkIns', 'sly', 'feint', 'brawl', 'pack', 'extra', 'robbed', 'dmg'] as const) expect(b[k], k).toBeGreaterThanOrEqual(a[k]);
      for (const k of ['patience', 'vault', 'cooldown', 'heal', 'downs'] as const) expect(b[k], k).toBeLessThanOrEqual(a[k]);
    }
  });
  it.each(nights)('hard is harder in every way on night index %i', (n) => {
    const [a, b] = [tuning(n, false), tuning(n, true)];
    for (const k of ['walkIns', 'sly', 'feint', 'brawl', 'pack', 'extra', 'robbed', 'dmg', 'healDelay'] as const) expect(b[k], k).toBeGreaterThan(a[k]);
    for (const k of ['patience', 'vault', 'cooldown', 'turns', 'heal', 'downs'] as const) expect(b[k], k).toBeLessThan(a[k]);
    expect(b.rush[1]).toBeLessThan(a.rush[1]);
  });
  it('stays in range for any sandbox heat', () => {
    for (const x of [-1, 0.4, 3.7, 99]) for (const v of Object.values(tuning(x, true)).flat()) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('labels', () => {
  const view: Box = { a: 0, y: 0, w: 1, h: 1 };
  const b = (a: number, y: number): Box => ({ a, y, w: 0.2, h: 0.1 });
  it('stay put when there is room, and make room when there is not', () => {
    expect(arrange(b(0, 0), [], view, null)).toEqual({ a: 0, y: 0 });
    const taken = [b(0, 0)];
    for (let i = 0; i < 8; i++) {
      const at = arrange(b(0.05, 0.02), taken, view, null)!;
      const box = { ...b(0, 0), ...at };
      expect(taken.some((t) => overlaps(t, box))).toBe(false);
      taken.push(box);
    }
    // Full up: better to wait than to cover somebody.
    expect(arrange(b(0, 0), [{ a: 0, y: 0, w: 2, h: 2 }], view, null)).toBeNull();
  });
  it('keeps flat panels apart right into their corners, however high or low they are seen', () => {
    let seed = 1;
    const rand = (lo: number, hi: number) => lo + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (hi - lo);
    const wide = { a: 0, y: 0, w: 3, h: 3 };
    let close = 0;
    for (let i = 0; i < 4000; i++) {
      const p = { a: 0, y: rand(-1, 1), w: rand(0.1, 0.6), h: rand(0.03, 0.25) };
      const q = { a: rand(-0.4, 0.4), y: p.y + rand(-0.3, 0.3), w: rand(0.1, 0.6), h: rand(0.03, 0.25) };
      const at = { ...q, ...arrange(q, [p], wide, null)! };
      // How high the edge of a flat panel really appears, this far round from its middle.
      const edge = (b: typeof p, up: number, a: number) => (b.y + up * b.h) * Math.cos(a - b.a);
      let gap = Infinity;
      for (let a = Math.max(p.a - p.w, at.a - at.w); a <= Math.min(p.a + p.w, at.a + at.w); a += 0.01) gap = Math.min(gap, Math.max(edge(p, -1, a) - edge(at, 1, a), edge(at, -1, a) - edge(p, 1, a)));
      expect(gap).toBeGreaterThan(0);
      if (gap < 0.05) close++;
    }
    // It has to have been a squeeze for this to mean anything.
    expect(close).toBeGreaterThan(500);
  });
});

describe('cast', () => {
  const file = readFileSync(new URL('../src/assets/cast.glb', import.meta.url));
  const size = file.readUInt32LE(12);
  const glb = JSON.parse(file.subarray(20, 20 + size).toString());
  const bin = file.subarray(28 + size);
  const names: string[] = glb.meshes.map((m: { name: string }) => m.name);
  const looks = [...PEOPLE, ...STRANGERS, ...Object.values(MONSTERS), ...DISGUISES, TRENCH_DISGUISE].map((x) => x.look.model).concat(Object.values(MONSTERS).flatMap((m) => m.other?.model ?? []));
  it('has a model for everyone, and a job for every model', () => {
    expect(looks.filter((m) => !names.includes(m))).toEqual([]);
    expect(names.filter((m) => !looks.includes(m))).toEqual([]);
  });
  it('never puts a monster in the queue as itself', () => {
    const beasts = ['ghoul', 'ghost', 'long', 'bear', 'handbear', 'gremlin', 'boss'];
    const queue = [...PEOPLE, ...STRANGERS, ...DISGUISES, TRENCH_DISGUISE].map((x) => x.look.model);
    expect(queue.filter((m) => beasts.includes(m))).toEqual([]);
    const loose = Object.values(MONSTERS).flatMap((m) => [m.look.model, m.other?.model]);
    expect(beasts.filter((m) => !loose.includes(m))).toEqual([]);
  });
  it('is rigged: every vertex fully weighted, all ten parts used, limbs a sensible length', () => {
    for (const m of glb.meshes) {
      const at = m.primitives[0].attributes;
      const bytes = (i: number) => {
        const a = glb.accessors[i];
        const from = glb.bufferViews[a.bufferView].byteOffset;
        return bin.subarray(from, from + a.count * 4);
      };
      const [bone, weight] = [bytes(at.JOINTS_0), bytes(at.WEIGHTS_0)];
      const share = new Array(10).fill(0);
      for (let i = 0; i < weight.length; i += 4) {
        expect(weight[i] + weight[i + 1] + weight[i + 2] + weight[i + 3]).toBe(255);
        for (let k = i; k < i + 4; k++) share[bone[k]] += weight[k] / 255;
      }
      expect(Math.min(...share), m.name).toBeGreaterThan(20);
      const d = m.extras;
      expect(d.inv.length).toBe(160);
      for (const k of ['ua', 'la', 'th', 'sh', 'torso']) expect(d[k] / d.s, `${m.name} ${k}`).toBeGreaterThan(0.2);
      for (const k of ['ua', 'la', 'th', 'sh', 'torso']) expect(d[k] / d.s, `${m.name} ${k}`).toBeLessThan(0.95);
    }
  });
});

describe('light', () => {
  const grid = bakeLight();
  it('pools under the lamps and fades into the corners', () => {
    const under = lightAt(grid, 0, 1.2, 0.4)[0] + lightAt(grid, 3.2, 1.2, 0.4)[0];
    expect(grid.every(Number.isFinite)).toBe(true);
    expect(lightAt(grid, 3.2, 1.2, 0.4)[0]).toBeGreaterThan(lightAt(grid, 5.3, 0.3, 3.8)[0] * 2);
    expect(under).toBeGreaterThan(0);
    // Under the bottom shelf is darker than the aisle beside it, the cooler lights its own aisle, and outside is dark.
    expect(lightAt(grid, -4.4, 1.2, -2.4)[1]).toBeGreaterThan(lightAt(grid, 4.4, 1.2, -2.4)[1] * 10);
    expect(lightAt(grid, 0, 1, -8.9)).toEqual([0, 0, 0, 0]);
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
    const s = { night: 3, grades: ['A', null, 'C'], grudges: { doug: 2 }, met: ['ghoul'], best: 41.5, cash: 12.5, owned: ['bat'], known: { scan: 2 }, hard: true, hardGrades: [null, 'B'] };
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
