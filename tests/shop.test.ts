import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Playlist, readAt, songSteps, TRACKS, type Mood } from '../src/core/tracks';
import { newStats } from '../src/game/orders';
import { blank, parse } from '../src/game/save';
import { buy, canAfford, money, takeHome, WARES } from '../src/game/shop';

describe('shop', () => {
  it('sells a thing once, for its price, to somebody who has the money', () => {
    const s = { ...blank(), cash: 25.5 };
    expect(canAfford(s)).toBe(true);
    expect(buy(s, 'bat')).toBe(true);
    expect(s).toMatchObject({ cash: 5.5, owned: ['bat'] });
    expect(buy(s, 'bat')).toBe(false);
    expect(buy(s, 'sledge')).toBe(false);
    expect(buy({ ...s, cash: 999 }, 'tank')).toBe(false);
    expect(s).toMatchObject({ cash: 5.5, owned: ['bat'] });
    expect(canAfford(s)).toBe(false);
  });
  it('sells only things that exist and have a place on the wall', () => {
    const defs = readFileSync('src/world/itemdefs.ts', 'utf8');
    const pegs = /const PEGS.*$/m.exec(readFileSync('src/world/items.ts', 'utf8'))![0];
    for (const w of WARES) {
      expect(defs).toContain(`id: '${w.id}'`);
      expect(pegs).toContain(`${w.id}: [`);
    }
  });
  it('never takes the mess out of the wages', () => {
    expect(takeHome({ ...newStats(), pay: 31.25, damages: 9000 })).toBe(31.25);
    expect(money(31.25)).toBe('$31.25');
    expect(money(20)).toBe('$20');
  });
  it('keeps the wallet in the save, and does not trust it', () => {
    const s = { ...blank(), cash: 12.5, owned: ['bat', 'club'] };
    expect(parse(JSON.stringify(s), 7)).toEqual(s);
    expect(parse('{"cash":-5,"owned":["bat","bat",3,null]}', 7)).toMatchObject({ cash: 0, owned: ['bat'] });
    expect(parse('{"cash":"lots","owned":"all"}', 7)).toMatchObject({ cash: 0, owned: [] });
  });
  it('lets anybody who worked here before the shop opened keep the bat', () => {
    expect(parse('{"night":3}', 7).owned).toEqual(['bat']);
    expect(parse('{"night":0}', 7).owned).toEqual([]);
    expect(parse('{"night":3,"owned":[]}', 7).owned).toEqual([]);
  });
});

describe('radio', () => {
  it.each(TRACKS.map((t) => [t.name, t] as const))('%s is written out properly', (_n, t) => {
    for (const k of ['kick', 'snare', 'hat', 'stab', 'bass'] as const) expect(t[k], k).toHaveLength(t.bar);
    for (const s of t.sections) {
      const every = (s.chords.length * t.bar) / s.lead.length;
      expect(Number.isInteger(every)).toBe(true);
      for (const n of s.lead) if (n !== null) expect(Number.isFinite(n)).toBe(true);
    }
    for (const i of t.order) expect(t.sections[i]).toBeDefined();
    // Every note written is one that gets played.
    let notes = 0;
    for (let i = 0; i < songSteps(t); i++) if (readAt(t, i).lead !== null) notes++;
    expect(notes).toBe(t.order.reduce((n, i) => n + t.sections[i].lead.filter((x) => x !== null).length, 0));
  });
  it('plays every song before repeating one, and never the same one twice running', () => {
    for (const mood of ['shop', 'fight', 'boss', 'hour'] as Mood[]) {
      const all = TRACKS.filter((t) => t.mood === mood);
      expect(all.length).toBeGreaterThan(0);
      const list = new Playlist();
      expect(new Set(all.map(() => list.next(mood)))).toEqual(new Set(all));
      if (all.length < 2) continue;
      let last = list.now;
      for (let i = 0; i < 60; i++) {
        const n = list.next(mood);
        expect(n).not.toBe(last);
        last = n;
      }
    }
  });
});
