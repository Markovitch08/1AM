import type { NightStats } from './orders';
import type { Save } from './save';

/** Things worth spending a wage on. Each is an item in `world/itemdefs.ts`, and hangs behind the counter once bought. */
export interface Ware {
  id: string;
  label: string;
  price: number;
  /** What it does for you, in a few words. */
  perk: string;
}
export const WARES: Ware[] = [
  { id: 'bat', label: 'THE BAT', price: 20, perk: 'a classic' },
  { id: 'club', label: 'NINE IRON', price: 35, perk: 'long reach' },
  { id: 'crowbar', label: 'CROWBAR', price: 50, perk: 'solid' },
  { id: 'katana', label: 'MALL KATANA', price: 90, perk: 'light, nasty' },
  { id: 'sledge', label: 'SLEDGEHAMMER', price: 120, perk: 'goes through walls' },
];

const cents = (n: number) => Math.round(n * 100) / 100;
export const money = (n: number) => `$${cents(n).toFixed(2).replace(/\.00$/, '')}`;

/** What the clerk goes home with. Everything put in the drawer, and nothing taken off for the mess: that is what insurance is for. */
export const takeHome = (s: NightStats) => cents(Math.max(0, s.pay));

/** Buys it if there is money for it and it is not already on the wall. */
export function buy(s: Save, id: string): boolean {
  const w = WARES.find((x) => x.id === id);
  if (!w || s.owned.includes(id) || s.cash < w.price) return false;
  s.cash = cents(s.cash - w.price);
  s.owned.push(id);
  return true;
}
/** Something new is within reach. */
export const canAfford = (s: Save) => WARES.some((w) => !s.owned.includes(w.id) && s.cash >= w.price);
