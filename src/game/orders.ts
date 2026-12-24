/** Pure checkout logic: what was wanted, what turned up, and what the customer makes of it. No rendering, no physics. */

export interface FoodPart {
  id: string;
  cook: number;
  fried: boolean;
  sauces: string[];
  fill: string | null;
}
export type RecipeId = 'burger' | 'cheeseburger' | 'works' | 'hotdog' | 'dogsauce' | 'fries' | 'coffee' | 'cola' | 'slush';
export interface Recipe {
  id: RecipeId;
  name: string;
  price: number;
  /** Item that must be the base, everything needed on it, and any sauce. */
  base: string;
  needs: string[];
  sauce?: string;
  fill?: string;
}
export const RECIPES: Record<RecipeId, Recipe> = {
  burger: { id: 'burger', name: 'Burger', price: 6.5, base: 'bun', needs: ['patty', 'bun'] },
  cheeseburger: { id: 'cheeseburger', name: 'Cheeseburger', price: 7.5, base: 'bun', needs: ['patty', 'cheese', 'bun'] },
  works: { id: 'works', name: 'The Works', price: 9.5, base: 'bun', needs: ['patty', 'cheese', 'lettuce', 'tomato', 'bun'] },
  hotdog: { id: 'hotdog', name: 'Hot Dog', price: 4.5, base: 'hbun', needs: ['sausage'] },
  dogsauce: { id: 'dogsauce', name: 'Hot Dog + Ketchup', price: 5, base: 'hbun', needs: ['sausage'], sauce: 'ketchup' },
  fries: { id: 'fries', name: 'Fries', price: 3.5, base: 'fries', needs: [] },
  coffee: { id: 'coffee', name: 'Coffee', price: 2.5, base: 'cup', needs: [], fill: 'coffee' },
  cola: { id: 'cola', name: 'Fountain Cola', price: 2.25, base: 'cup', needs: [], fill: 'cola' },
  slush: { id: 'slush', name: 'Blue Slush', price: 3.25, base: 'cup', needs: [], fill: 'slush' },
};

export interface Order {
  products: string[];
  food: RecipeId[];
}
export interface Scan {
  id: string;
  price: number;
}
export type Remark = 'perfect' | 'fine' | 'free' | 'overcharged' | 'missing' | 'raw' | 'burnt' | 'weird' | 'nothing' | 'fried' | 'slow';
export interface Verdict {
  /** 0 to 100. */
  score: number;
  bill: number;
  tip: number;
  remarks: Remark[];
}

const COOKED = new Set(['patty', 'sausage']);

/** How well one plated thing matches a recipe, 0 to 1. */
export function match(r: Recipe, plate: FoodPart[]): { fit: number; flaws: Remark[] } {
  const [base, ...rest] = plate;
  if (!base) return { fit: 0, flaws: ['missing'] };
  const flaws: Remark[] = [];
  const want = [...r.needs];
  let hit = base.id === r.base ? 1 : 0;
  let extra = base.id === r.base ? 0 : 1;
  for (const p of rest) {
    const i = want.indexOf(p.id);
    if (i >= 0) {
      want.splice(i, 1);
      hit++;
    } else extra++;
  }
  let fit = hit / (1 + r.needs.length);
  if (want.length) flaws.push('missing');
  if (extra) {
    fit -= extra * 0.12;
    flaws.push('weird');
  }
  for (const p of plate) {
    if (!COOKED.has(p.id)) {
      if (p.cook > 1.6) flaws.push('burnt');
      continue;
    }
    if (p.cook < 0.7) {
      fit -= 0.35;
      flaws.push('raw');
    } else if (p.cook > 1.6) {
      fit -= 0.25;
      flaws.push('burnt');
    }
  }
  if (r.fill && base.fill !== r.fill) {
    fit -= base.fill ? 0.5 : 0.8;
    flaws.push(base.fill ? 'weird' : 'missing');
  }
  if (r.sauce && !plate.some((p) => p.sauces.includes(r.sauce!))) {
    fit -= 0.2;
    flaws.push('missing');
  }
  return { fit: Math.max(0, Math.min(1, fit)), flaws };
}

/** `patience` is 1 for a customer who was served at once, 0 for one about to walk out. */
export function judge(o: Order, brought: string[], scans: Scan[], plates: FoodPart[][], patience: number): Verdict {
  const remarks = new Set<Remark>();
  let score = 100;
  let bill = scans.reduce((s, x) => s + x.price, 0);

  // Goods: compare what was rung up with what they carried to the counter.
  const rung = new Map<string, number>();
  for (const s of scans) rung.set(s.id, (rung.get(s.id) ?? 0) + 1);
  let over = 0;
  let free = 0;
  for (const id of new Set([...brought, ...rung.keys()])) {
    const d = (rung.get(id) ?? 0) - brought.filter((b) => b === id).length;
    if (d > 0) over += d;
    else free -= d;
  }
  if (over) {
    score -= Math.min(45, over * 15);
    remarks.add('overcharged');
  }
  if (free) {
    // They are thrilled. Head office is not.
    score -= Math.min(36, free * 12);
    remarks.add('free');
  }

  // Food: give each order line the best plate still on the mat.
  const left = [...plates];
  const slots = o.food.length;
  for (const id of o.food) {
    const r = RECIPES[id];
    let best = -1;
    let bf = { fit: 0, flaws: ['missing'] as Remark[] };
    left.forEach((p, i) => {
      const m = match(r, p);
      if (m.fit > bf.fit) [best, bf] = [i, m];
    });
    if (best >= 0) left.splice(best, 1);
    else if (left.length) {
      // Wrong thing entirely, but it is something.
      left.shift();
      bf = { fit: 0.1, flaws: ['weird'] };
    }
    bf.flaws.forEach((f) => remarks.add(f));
    score -= ((1 - bf.fit) * 70) / slots;
    bill += r.price * (bf.fit > 0.05 ? 1 : 0);
  }
  if (left.length) {
    // Things nobody asked for: mildly confusing, occasionally delightful.
    score -= Math.min(12, left.length * 4);
    remarks.add('weird');
  }
  if (plates.flat().some((p) => p.fried && p.id !== 'fries')) {
    score += 8;
    remarks.add('fried');
  }
  if (!plates.length && slots && !brought.length) remarks.add('nothing');
  if (patience < 0.35) {
    score -= 15;
    remarks.add('slow');
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  if (score >= 90 && !over) remarks.add('perfect');
  else if (score >= 60) remarks.add('fine');
  const tip = score < 50 ? 0 : Math.round(((score - 50) / 50) * (1 + bill * 0.18) * 100) / 100;
  return { score, bill: Math.round(bill * 100) / 100, tip, remarks: [...remarks] };
}

export interface NightStats {
  served: number;
  walkouts: number;
  scoreSum: number;
  pay: number;
  tips: number;
  damages: number;
  humansOut: number;
  monstersOut: number;
  monstersLeft: number;
  playerDowns: number;
}
export const newStats = (): NightStats => ({ served: 0, walkouts: 0, scoreSum: 0, pay: 0, tips: 0, damages: 0, humansOut: 0, monstersOut: 0, monstersLeft: 0, playerDowns: 0 });

/** Letter grade. Damage is deliberately cheap: making a mess is the job. */
export function grade(s: NightStats): string {
  const total = s.served + s.walkouts + s.humansOut;
  const service = total ? s.scoreSum / total : 60;
  let v = service + s.monstersOut * 7 - s.monstersLeft * 9 - s.humansOut * 5 - s.playerDowns * 10 - Math.min(12, s.damages / 260);
  v = Math.round(v);
  return v >= 92 ? 'S' : v >= 78 ? 'A' : v >= 62 ? 'B' : v >= 46 ? 'C' : v >= 28 ? 'D' : 'F';
}
