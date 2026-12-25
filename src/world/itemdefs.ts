import * as THREE from 'three';
import { at, ball, box, cyl, merge, torus, type Paint } from '../core/build';
import { uvOf } from '../core/textures';

export type Shape = { t: 'box'; w: number; h: number; d: number } | { t: 'cyl'; r: number; h: number } | { t: 'ball'; r: number };
export interface ItemDef {
  id: string;
  name: string;
  shape: Shape;
  mass: number;
  geo: () => THREE.BufferGeometry;
  max: number;
  /** Shelf products have a price and can be scanned. */
  price?: number;
  where?: 'shelf' | 'cooler';
  /** Ingredients that stack, and how thick they are in a stack. */
  stack?: number;
  /** Things that open a stack: burger bun or hot dog bun. */
  base?: 'burger' | 'dog';
  cooks?: boolean;
  /** Goes bang when heated. */
  volatile?: boolean;
  metal?: boolean;
  /** Shatters when thrown hard enough. */
  fragile?: boolean;
  /** Held like a tool: where the palm sits, and tilt. */
  grip?: { y: number; /** Points where the finger points, like a gun, rather than lying along the fist. */ level?: true };
  /** Hit damage multiplier when used as a weapon. */
  hurt?: number;
}

const can = (r: number, h: number, tile: string, lid: Paint = 0xc9d2d6) =>
  merge(
    at(cyl(r, r, h * 0.86, 0xffffff, 12, uvOf(tile))),
    at(cyl(r * 0.86, r, h * 0.07, lid, 12), 0, h * 0.465),
    at(cyl(r, r * 0.86, h * 0.07, lid, 12), 0, -h * 0.465),
  );
const bottle = (r: number, h: number, tile: string, glass: Paint, cap: Paint) =>
  merge(
    at(cyl(r, r, h * 0.6, 0xffffff, 10, uvOf(tile)), 0, -h * 0.2),
    at(cyl(r * 0.36, r, h * 0.2, glass, 10), 0, h * 0.2),
    at(cyl(r * 0.36, r * 0.36, h * 0.12, glass, 8), 0, h * 0.36),
    at(cyl(r * 0.42, r * 0.42, h * 0.08, cap, 8), 0, h * 0.46),
  );
const carton = (w: number, h: number, d: number, tile: string, bevel = 0.004) => box(w, h, d, 0xffffff, bevel, uvOf(tile));

const defs: ItemDef[] = [
  // ---- Shelf stock ----
  { id: 'cola', name: 'Fizz Cola', price: 1.99, where: 'cooler', shape: { t: 'cyl', r: 0.034, h: 0.13 }, mass: 0.36, max: 34, volatile: true, metal: true, geo: () => can(0.034, 0.13, 'cola') },
  { id: 'energy', name: 'WIRED Energy', price: 3.49, where: 'cooler', shape: { t: 'cyl', r: 0.03, h: 0.17 }, mass: 0.4, max: 26, volatile: true, metal: true, geo: () => can(0.03, 0.17, 'energy') },
  { id: 'water', name: 'Wet Water', price: 2.29, where: 'cooler', shape: { t: 'cyl', r: 0.036, h: 0.22 }, mass: 0.45, max: 22, geo: () => bottle(0.036, 0.22, 'water', 0xa9d9ec, 0x1f5fa8) },
  { id: 'milk', name: 'Milk, Probably', price: 3.19, where: 'cooler', shape: { t: 'box', w: 0.09, h: 0.2, d: 0.09 }, mass: 0.6, max: 20, geo: () => merge(at(carton(0.09, 0.16, 0.09, 'milk'), 0, -0.02), at(box(0.09, 0.03, 0.05, 0xf3efe4), 0, 0.072), at(box(0.09, 0.03, 0.012, 0x2b62b5), 0, 0.087)) },
  { id: 'beer', name: 'Old Sock Lager', price: 4.5, where: 'cooler', shape: { t: 'cyl', r: 0.033, h: 0.24 }, mass: 0.5, max: 24, fragile: true, hurt: 1.5, geo: () => bottle(0.033, 0.24, 'beer', 0x7a4214, 0xe9c860) },
  { id: 'chips', name: 'Kronch Chips', price: 2.79, where: 'shelf', shape: { t: 'box', w: 0.18, h: 0.24, d: 0.07 }, mass: 0.12, max: 24, geo: () => merge(carton(0.17, 0.2, 0.07, 'chips', 0.03), at(box(0.18, 0.02, 0.01, 0xf7d23c), 0, 0.11), at(box(0.18, 0.02, 0.01, 0xf7d23c), 0, -0.11)) },
  { id: 'candy', name: 'Nub Bar', price: 1.25, where: 'shelf', shape: { t: 'box', w: 0.15, h: 0.055, d: 0.04 }, mass: 0.1, max: 24, geo: () => carton(0.15, 0.055, 0.04, 'candy', 0.01) },
  { id: 'cereal', name: "Sad-O's", price: 4.99, where: 'shelf', shape: { t: 'box', w: 0.19, h: 0.28, d: 0.07 }, mass: 0.35, max: 22, geo: () => carton(0.19, 0.28, 0.07, 'cereal') },
  { id: 'soup', name: 'Hot Water Soup', price: 1.79, where: 'shelf', shape: { t: 'cyl', r: 0.04, h: 0.11 }, mass: 0.42, max: 26, volatile: true, metal: true, geo: () => can(0.04, 0.11, 'soup') },
  { id: 'tp', name: 'Toilet Paper', price: 6.49, where: 'shelf', shape: { t: 'box', w: 0.24, h: 0.2, d: 0.13 }, mass: 0.2, max: 18, geo: () => carton(0.24, 0.2, 0.13, 'tp', 0.03) },
  { id: 'mag', name: 'Ghoul Digest', price: 5.99, where: 'shelf', shape: { t: 'box', w: 0.17, h: 0.23, d: 0.018 }, mass: 0.15, max: 16, geo: () => carton(0.17, 0.23, 0.018, 'mag', 0) },
  { id: 'pet', name: 'Dog Food (for dogs)', price: 7.25, where: 'shelf', shape: { t: 'box', w: 0.2, h: 0.26, d: 0.1 }, mass: 0.9, max: 14, geo: () => carton(0.2, 0.26, 0.1, 'pet', 0.03) },
  { id: 'bleach', name: 'Bleach', price: 3.99, where: 'shelf', shape: { t: 'cyl', r: 0.055, h: 0.26 }, mass: 0.8, max: 16, geo: () => bottle(0.055, 0.26, 'bleach', 0xe9f2f7, 0xc3202b) },
  { id: 'donuts', name: 'Day-Old Donuts', price: 3.75, where: 'shelf', shape: { t: 'box', w: 0.26, h: 0.07, d: 0.2 }, mass: 0.3, max: 16, geo: () => merge(at(box(0.26, 0.065, 0.2, 0xf6bcd0, 0.004)), at(box(0.25, 0.006, 0.19, 0xffffff, 0, uvOf('donuts')), 0, 0.033)) },

  // ---- Food ----
  { id: 'bun', name: 'bun', shape: { t: 'cyl', r: 0.055, h: 0.035 }, mass: 0.12, max: 18, stack: 0.034, base: 'burger', cooks: true, geo: () => merge(at(ball(0.056, 0xffffff, 1, 0.5, 1, 14), 0, -0.006), at(cyl(0.055, 0.05, 0.014, 0xf0d6a0, 14), 0, -0.011)) },
  { id: 'patty', name: 'patty', shape: { t: 'cyl', r: 0.055, h: 0.022 }, mass: 0.18, max: 14, stack: 0.022, cooks: true, geo: () => merge(at(cyl(0.055, 0.057, 0.014, 0xffffff, 12), 0, 0.004), at(cyl(0.057, 0.052, 0.008, 0xdddddd, 12), 0, -0.007)) },
  { id: 'cheese', name: 'cheese', shape: { t: 'box', w: 0.1, h: 0.008, d: 0.1 }, mass: 0.05, max: 12, stack: 0.007, geo: () => carton(0.1, 0.007, 0.1, 'cheese', 0) },
  { id: 'lettuce', name: 'lettuce', shape: { t: 'cyl', r: 0.06, h: 0.012 }, mass: 0.04, max: 12, stack: 0.01, geo: () => merge(...[0, 1, 2, 3, 4].map((i) => at(ball(0.036, i % 2 ? 0x7cc14a : 0x5aa53a, 1, 0.18, 1, 7), Math.cos(i * 1.26) * 0.03, 0, Math.sin(i * 1.26) * 0.03, 0.15 * (i - 2)))) },
  { id: 'tomato', name: 'tomato', shape: { t: 'cyl', r: 0.045, h: 0.012 }, mass: 0.06, max: 12, stack: 0.01, geo: () => cyl(0.045, 0.045, 0.011, 0xffffff, 12, uvOf('tomato')) },
  { id: 'hbun', name: 'long bun', shape: { t: 'box', w: 0.17, h: 0.045, d: 0.07 }, mass: 0.12, max: 10, base: 'dog', cooks: true, geo: () => merge(at(ball(0.5, 0xffffff, 0.17, 0.045, 0.034, 12), 0, 0, 0.02), at(ball(0.5, 0xffffff, 0.17, 0.045, 0.034, 12), 0, 0, -0.02), at(box(0.13, 0.014, 0.05, 0xf0d6a0), 0, -0.01)) },
  { id: 'sausage', name: 'sausage', shape: { t: 'box', w: 0.17, h: 0.03, d: 0.03 }, mass: 0.14, max: 12, stack: 0.02, cooks: true, geo: () => merge(at(cyl(0.015, 0.015, 0.14, 0xffffff, 8), 0, 0, 0, 0, 0, Math.PI / 2), at(ball(0.015, 0xffffff), 0.07), at(ball(0.015, 0xffffff), -0.07)) },
  { id: 'potato', name: 'potato', shape: { t: 'ball', r: 0.042 }, mass: 0.22, max: 10, cooks: true, geo: () => ball(0.042, 0xffffff, 1.3, 0.95, 1, 9) },
  { id: 'fries', name: 'fries', shape: { t: 'box', w: 0.08, h: 0.11, d: 0.045 }, mass: 0.14, max: 10, geo: () => merge(at(carton(0.08, 0.08, 0.045, 'fries', 0.004), 0, -0.02), ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => at(box(0.009, 0.075, 0.009, i % 2 ? 0xf5cf5a : 0xe3b23a), -0.03 + (i % 5) * 0.015, 0.03 + ((i * 7) % 5) * 0.005, i > 4 ? 0.01 : -0.01, 0.12 * ((i % 3) - 1), 0, 0.1 * ((i % 4) - 1.5)))) },
  { id: 'cup', name: 'cup', shape: { t: 'cyl', r: 0.04, h: 0.12 }, mass: 0.1, max: 12, geo: () => merge(at(openCup(0.042, 0.032, 0.12)), at(cyl(0.032, 0.032, 0.004, 0xe8e2d2, 12), 0, -0.057)) },

  // ---- Tools, weapons, clutter ----
  { id: 'bat', name: 'The Bat', shape: { t: 'cyl', r: 0.032, h: 0.84 }, mass: 0.9, max: 1, hurt: 2.1, grip: { y: -0.31 }, geo: () => merge(at(cyl(0.034, 0.026, 0.42, 0xffffff, 12, uvOf('bat')), 0, 0.2), at(cyl(0.026, 0.014, 0.2, 0xd3a363, 10), 0, -0.11), at(cyl(0.015, 0.015, 0.22, 0x23272b, 10), 0, -0.31), at(cyl(0.024, 0.024, 0.02, 0xd3a363, 10), 0, -0.42)) },
  { id: 'club', name: 'Nine Iron', shape: { t: 'cyl', r: 0.022, h: 0.98 }, mass: 0.75, max: 1, metal: true, hurt: 2.6, grip: { y: -0.38 }, geo: () => merge(at(cyl(0.006, 0.007, 0.72, 0xc9d2d6, 8), 0, 0.09), at(cyl(0.014, 0.011, 0.25, 0x23272b, 10), 0, -0.365), at(cyl(0.0145, 0.0145, 0.02, 0xef6a3d, 10), 0, -0.24), at(box(0.1, 0.055, 0.024, [0x8b979b, 0xdfe6e8], 0.008), 0.035, 0.455, 0, 0, 0, 0.35)) },
  { id: 'crowbar', name: 'Crowbar', shape: { t: 'cyl', r: 0.026, h: 0.66 }, mass: 1.05, max: 1, metal: true, hurt: 2.45, grip: { y: -0.2 }, geo: () => merge(at(cyl(0.012, 0.012, 0.54, 0xc3202b, 8), 0, -0.01), at(box(0.024, 0.075, 0.024, 0xc3202b, 0.006), 0.018, 0.28, 0, 0, 0, -0.55), at(box(0.026, 0.07, 0.022, 0xc3202b, 0.006), 0.06, 0.3, 0, 0, 0, -1.6), at(box(0.036, 0.045, 0.008, 0xb9c4c8), 0.098, 0.283, 0, 0, 0, -2.3), at(box(0.036, 0.075, 0.009, 0xb9c4c8), -0.006, -0.3, 0, 0, 0, 0.2)) },
  { id: 'katana', name: 'Mall Katana', shape: { t: 'box', w: 0.045, h: 0.98, d: 0.03 }, mass: 0.8, max: 1, metal: true, hurt: 3.4, grip: { y: -0.35 }, geo: () => merge(...[0, 1, 2, 3, 4].map((i) => at(box(0.026 - i * 0.0012, 0.142, 0.006, [0xaab7bc, 0xf2f6f7]), 0.0035 * i * i * 0.5, -0.12 + i * 0.137, 0, 0, 0, -0.026 * i)), at(cyl(0.042, 0.042, 0.009, 0xe9b414, 14), 0, -0.2), at(cyl(0.015, 0.016, 0.27, 0x23272b, 10), 0, -0.34), ...[0, 1, 2, 3, 4].map((i) => at(box(0.018, 0.018, 0.034, 0xc3202b), 0, -0.24 - i * 0.05, 0, 0, 0, Math.PI / 4)), at(cyl(0.018, 0.018, 0.012, 0xe9b414, 10), 0, -0.48)) },
  { id: 'sledge', name: 'Sledgehammer', shape: { t: 'box', w: 0.2, h: 0.84, d: 0.09 }, mass: 2.8, max: 1, metal: true, hurt: 2.1, grip: { y: -0.27 }, geo: () => merge(at(cyl(0.016, 0.018, 0.78, 0xd3a363, 10), 0, -0.02), at(cyl(0.02, 0.02, 0.2, 0xf3c51b, 10), 0, -0.3), at(box(0.13, 0.085, 0.085, 0x4b575d, 0.012), 0, 0.36), ...[-1, 1].map((s) => at(box(0.036, 0.094, 0.094, [0x8b979b, 0xc9d2d6], 0.01), s * 0.08, 0.36))) },
  { id: 'pan', name: 'Frying Pan', shape: { t: 'box', w: 0.22, h: 0.42, d: 0.045 }, mass: 0.9, max: 1, metal: true, hurt: 1.9, grip: { y: -0.15 }, geo: () => merge(at(cyl(0.115, 0.1, 0.035, 0x2b2f33, 16), 0, 0.09, 0, Math.PI / 2), at(cyl(0.1, 0.1, 0.004, 0x454b50, 16), 0, 0.09, 0.017, Math.PI / 2), at(box(0.026, 0.2, 0.014, 0x8a2a1c, 0.006), 0, -0.11)) },
  { id: 'spatula', name: 'Spatula', shape: { t: 'box', w: 0.08, h: 0.34, d: 0.016 }, mass: 0.2, max: 2, metal: true, hurt: 0.8, grip: { y: -0.11 }, geo: () => merge(at(box(0.08, 0.1, 0.005, 0xb9c4c8), 0, 0.12), at(box(0.014, 0.13, 0.008, 0x8d989c), 0, 0.01), at(box(0.026, 0.12, 0.018, 0x1b1e21, 0.006), 0, -0.11)) },
  { id: 'fish', name: 'Catch of the Year', shape: { t: 'box', w: 0.16, h: 0.62, d: 0.07 }, mass: 1.4, max: 1, hurt: 1.8, grip: { y: -0.23 }, geo: () => merge(at(ball(0.5, [0x5f86a0, 0x8fb4c4], 0.17, 0.5, 0.075, 12), 0, 0.03), at(ball(0.5, 0xd8e4e4, 0.1, 0.4, 0.078, 10), 0.03, 0.04), at(box(0.17, 0.05, 0.02, 0x4a6d84, 0.008), 0, -0.24), at(box(0.12, 0.05, 0.02, 0x4a6d84, 0.008), 0, -0.21), ...[-1, 1].flatMap((s) => [at(ball(0.017, 0xffffff), -0.02, 0.2, s * 0.03), at(ball(0.009, 0x111111), -0.022, 0.204, s * 0.043)])) },
  { id: 'extinguisher', name: 'Fire Extinguisher', shape: { t: 'cyl', r: 0.065, h: 0.44 }, mass: 2.2, max: 1, metal: true, hurt: 1.7, grip: { y: 0.15, level: true }, geo: () => merge(at(cyl(0.065, 0.065, 0.3, 0xffffff, 14, uvOf('exting')), 0, -0.05), at(ball(0.065, 0xc81e1e, 1, 0.5, 1), 0, 0.1), at(box(0.03, 0.05, 0.13, 0x202428, 0.008), 0, 0.17, -0.02), at(cyl(0.014, 0.024, 0.13, 0x202428, 8), 0, 0.17, -0.13, -Math.PI / 2)) },
  { id: 'ketchup', name: 'Ketchup', shape: { t: 'cyl', r: 0.034, h: 0.2 }, mass: 0.35, max: 1, grip: { y: -0.03 }, geo: () => merge(at(cyl(0.034, 0.036, 0.13, 0xffffff, 12, uvOf('ketchup')), 0, -0.035), at(cyl(0.008, 0.034, 0.05, 0xf4efe2, 10), 0, 0.055), at(cyl(0.004, 0.008, 0.03, 0xf4efe2, 8), 0, 0.09)) },
  { id: 'mustard', name: 'Mustard', shape: { t: 'cyl', r: 0.034, h: 0.2 }, mass: 0.35, max: 1, grip: { y: -0.03 }, geo: () => merge(at(cyl(0.034, 0.036, 0.13, 0xffffff, 12, uvOf('mustard')), 0, -0.035), at(cyl(0.008, 0.034, 0.05, 0xf4efe2, 10), 0, 0.055), at(cyl(0.004, 0.008, 0.03, 0xf4efe2, 8), 0, 0.09)) },
  { id: 'gun', name: 'Scan Gun', shape: { t: 'box', w: 0.05, h: 0.19, d: 0.13 }, mass: 0.35, max: 1, hurt: 0.8, grip: { y: -0.035, level: true }, geo: () => merge(at(box(0.05, 0.055, 0.14, 0xe9b414, 0.012), 0, 0.06, -0.02), at(box(0.04, 0.03, 0.012, 0xc3202b), 0, 0.06, -0.094), at(box(0.036, 0.12, 0.045, 0x23272b, 0.01), 0, -0.03, 0.02, 0.16), at(box(0.01, 0.03, 0.012, 0xc3202b), 0, 0.012, -0.022)) },
  { id: 'torch', name: 'Purple Torch', shape: { t: 'cyl', r: 0.026, h: 0.2 }, mass: 0.3, max: 1, metal: true, hurt: 0.8, grip: { y: -0.02, level: true, }, geo: () => merge(at(cyl(0.019, 0.019, 0.13, 0x2b2f33, 12), 0, -0.02), at(cyl(0.028, 0.02, 0.05, 0x3f4a52, 12), 0, 0.065), at(cyl(0.024, 0.024, 0.004, 0x8a5cff, 12), 0, 0.091), at(box(0.012, 0.03, 0.01, 0xc3202b, 0.003), 0, 0, -0.02)) },
  { id: 'phone', name: 'Phone', shape: { t: 'box', w: 0.05, h: 0.2, d: 0.05 }, mass: 0.25, max: 1, grip: { y: 0 }, geo: () => merge(at(box(0.036, 0.16, 0.026, 0xc3202b, 0.01)), at(box(0.046, 0.05, 0.05, 0xc3202b, 0.014), 0, 0.078, -0.014), at(box(0.046, 0.05, 0.05, 0xc3202b, 0.014), 0, -0.078, -0.014)) },
  { id: 'radio', name: 'Radio', shape: { t: 'box', w: 0.28, h: 0.17, d: 0.09 }, mass: 1.1, max: 1, hurt: 1.4, geo: () => merge(at(box(0.28, 0.17, 0.08, 0x37424a, 0.012)), at(box(0.26, 0.15, 0.004, 0xffffff, 0, uvOf('radio')), 0, 0, 0.041), at(cyl(0.003, 0.003, 0.2, 0xaab4b9, 6), 0.11, 0.17, 0, 0, 0, -0.35)) },
  { id: 'trash', name: 'Trash Can', shape: { t: 'cyl', r: 0.17, h: 0.5 }, mass: 2.4, max: 1, metal: true, hurt: 1.5, geo: () => merge(at(cyl(0.18, 0.15, 0.48, [0x5c676c, 0x8b979b], 14)), at(torus(0.18, 0.014, 0xb4bfc3, 16), 0, 0.24, 0, Math.PI / 2), at(cyl(0.165, 0.165, 0.01, 0x14181a, 14), 0, 0.225)) },
  { id: 'wetsign', name: 'Wet Floor Sign', shape: { t: 'box', w: 0.28, h: 0.6, d: 0.16 }, mass: 0.9, max: 1, hurt: 1.3, geo: () => merge(at(box(0.28, 0.6, 0.012, 0xffffff, 0, uvOf('wetsign')), 0, 0, 0.055, -0.16), at(box(0.28, 0.6, 0.012, 0xffffff, 0, uvOf('wetsign')), 0, 0, -0.055, 0.16)) },
  { id: 'cash', name: 'Cash', shape: { t: 'box', w: 0.15, h: 0.016, d: 0.07 }, mass: 0.06, max: 30, geo: () => merge(box(0.15, 0.012, 0.07, 0xffffff, 0, uvOf('cash')), at(box(0.03, 0.015, 0.073, 0xf4efe2))) },
  { id: 'bag', name: 'Paper Bag', shape: { t: 'box', w: 0.2, h: 0.28, d: 0.13 }, mass: 0.2, max: 6, geo: () => carton(0.2, 0.28, 0.13, 'bag', 0.004) },
  { id: 'crate', name: 'Crate', shape: { t: 'box', w: 0.4, h: 0.4, d: 0.4 }, mass: 3, max: 6, hurt: 1.4, geo: () => carton(0.4, 0.4, 0.4, 'crate', 0.012) },
];

/** Open-topped tapered cup wall, visible from both sides. */
function openCup(rt: number, rb: number, h: number) {
  const outer = cylOpen(rt, rb, h, false);
  const inner = cylOpen(rt * 0.95, rb * 0.95, h, true);
  return merge(outer, inner);
}
function cylOpen(rt: number, rb: number, h: number, flip: boolean) {
  const c = cyl(rt, rb, h, flip ? 0xe8e2d2 : 0xffffff, 12, flip ? undefined : uvOf('cup'));
  const src = c.attributes;
  const keep: number[] = [];
  for (let i = 0; i < src.position.count; i += 3) if (Math.abs(src.normal.getY(i)) < 0.9) keep.push(...(flip ? [i, i + 2, i + 1] : [i, i + 1, i + 2]));
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    const a = src[k] as THREE.BufferAttribute;
    const out = new Float32Array(keep.length * n);
    keep.forEach((s, d) => {
      for (let j = 0; j < n; j++) out[d * n + j] = a.array[s * n + j] * (flip && k === 'normal' ? -1 : 1);
    });
    g.setAttribute(k, new THREE.BufferAttribute(out, n));
  }
  return g;
}

export const DEFS: Record<string, ItemDef> = Object.fromEntries(defs.map((d) => [d.id, d]));
export const PRODUCTS = defs.filter((d) => d.price !== undefined);
export const halfH = (d: ItemDef) => (d.shape.t === 'ball' ? d.shape.r : d.shape.h / 2);
/** Rough bounding radius, for grabbing and hit tests. */
export const reach = (d: ItemDef) => (d.shape.t === 'ball' ? d.shape.r : d.shape.t === 'cyl' ? Math.hypot(d.shape.r, d.shape.h / 2) : Math.hypot(d.shape.w, d.shape.h, d.shape.d) / 2);
