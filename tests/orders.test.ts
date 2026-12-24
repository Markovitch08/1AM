import { describe, expect, it } from 'vitest';
import { grade, judge, match, newStats, RECIPES, type FoodPart } from '../src/game/orders';

const part = (id: string, o: Partial<FoodPart> = {}): FoodPart => ({ id, cook: 0, fried: false, sauces: [], fill: null, ...o });
const burger = (cook = 1) => [part('bun'), part('patty', { cook }), part('bun')];

describe('match', () => {
  it('gives full marks to a correct burger', () => expect(match(RECIPES.burger, burger())).toEqual({ fit: 1, flaws: [] }));
  it('notices raw, burnt and missing', () => {
    expect(match(RECIPES.burger, burger(0.2)).flaws).toEqual(['raw']);
    expect(match(RECIPES.burger, burger(2)).flaws).toEqual(['burnt']);
    expect(match(RECIPES.burger, [part('bun'), part('patty', { cook: 1 })]).flaws).toEqual(['missing']);
  });
  it('wants the right drink in the cup', () => {
    expect(match(RECIPES.coffee, [part('cup', { fill: 'coffee' })]).fit).toBe(1);
    expect(match(RECIPES.coffee, [part('cup', { fill: 'slush' })]).fit).toBeLessThan(0.6);
    expect(match(RECIPES.coffee, [part('cup')]).fit).toBeLessThan(0.3);
  });
  it('accepts ketchup on any part of the hot dog', () => {
    expect(match(RECIPES.dogsauce, [part('hbun'), part('sausage', { cook: 1, sauces: ['ketchup'] })]).fit).toBe(1);
  });
});

describe('judge', () => {
  const soup = { id: 'soup', price: 2 };
  it('pays full price for a clean sale', () => {
    const v = judge({ products: ['soup'], food: ['burger'] }, ['soup'], [soup], [burger()], 1);
    expect(v.score).toBe(100);
    expect(v.bill).toBe(8.5);
    expect(v.remarks).toContain('perfect');
  });
  it('charging twice costs more than forgetting to charge', () => {
    const twice = judge({ products: ['soup'], food: [] }, ['soup'], [soup, soup], [], 1);
    const free = judge({ products: ['soup'], food: [] }, ['soup'], [], [], 1);
    expect(twice.remarks).toContain('overcharged');
    expect(free.remarks).toContain('free');
    expect(free.remarks).not.toContain('perfect');
    expect(twice.score).toBeLessThan(free.score);
  });
  it('matches plates to orders in whichever order they were plated', () => {
    const v = judge({ products: [], food: ['burger', 'coffee'] }, [], [], [[part('cup', { fill: 'coffee' })], burger()], 1);
    expect(v.score).toBe(100);
  });
  it('gives no tip for handing over nothing', () => {
    const v = judge({ products: [], food: ['burger'] }, [], [], [], 1);
    expect(v.remarks).toContain('nothing');
    expect(v.tip).toBe(0);
    expect(v.bill).toBe(0);
  });
});

describe('grade', () => {
  it('rewards service, forgives mess, minds flattened customers', () => {
    const good = { ...newStats(), served: 4, scoreSum: 390, damages: 900, monstersOut: 1 };
    expect(grade(good)).toBe('S');
    expect(grade({ ...good, humansOut: 4 })).not.toBe('S');
    // Levelling the whole shop costs less than one more customer going home unhappy.
    expect(grade({ ...good, damages: 20000 })).toBe('S');
    expect(grade({ ...newStats(), walkouts: 5 })).toBe('F');
  });
});
