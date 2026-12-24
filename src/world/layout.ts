import { aabb } from '../core/util';

/**
 * Store floor plan, in metres. The player stands behind the counter looking down -Z at the front door.
 *
 *   z=-5  glass front, door at x=0
 *   z=-3.2..-1.0  four shelving gondolas, centre aisle open
 *   z=1.3..1.95   front counter
 *   z=1.95..3.4   the player's pit, boxed in by side counters
 *   z=3.4..4      kitchen counter
 */
export const ROOM = { x0: -5.5, x1: 5.5, z0: -5, z1: 4, h: 3 };
export const TOP = 0.92;

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}
export const COUNTERS = {
  front: { x: 0, z: 1.625, w: 5.2, d: 0.65 },
  left: { x: -2.3, z: 2.675, w: 0.6, d: 1.45 },
  right: { x: 2.3, z: 2.675, w: 0.6, d: 1.45 },
  kitchen: { x: 0, z: 3.7, w: 5.2, d: 0.6 },
} satisfies Record<string, Rect>;
/** The cupboard under the kitchen counter that opens: left and right edge. */
export const CUPBOARD = { x0: 0.35, x1: 1.25, y0: 0.13, y1: 0.72, z0: 3.4, z1: 3.88 };
/** Counters you can haul yourself over. */
export const VAULTS: Rect[] = [COUNTERS.front, COUNTERS.left, COUNTERS.right];
export const PIT = { x0: -2, x1: 2, z0: 1.95, z1: 3.4 };
export const inPit = (x: number, z: number) => x > PIT.x0 - 0.3 && x < PIT.x1 + 0.3 && z > PIT.z0 - 0.33 && z < PIT.z1 + 0.3;

export const GONDOLAS: Rect[] = [-3.5, -1.9, 1.9, 3.5].map((x) => ({ x, z: -2.1, w: 0.7, d: 2.2 }));
export const COOLER: Rect = { x: -5.12, z: -2.4, w: 0.72, d: 3.6 };

export const SPAWN = { x: 0, z: 2.72 };
/** Where the queue stands, front to back. */
export const QUEUE = [
  { x: 0, z: 0.88 },
  { x: 0.05, z: -0.15 },
  { x: -0.05, z: -1.15 },
];
export const DOOR = { x: 0, z: -5, w: 1.4 };
export const OUTSIDE = { x: 0, z: -7.2 };

export const LAMPS: [number, number][] = [
  [-3.2, -2.6],
  [3.2, -2.6],
  [0, -2.6],
  [-3.2, 0.4],
  [3.2, 0.4],
  [0, 2.5],
];

// ---- Working spots on the counters ----
export const SPOT = {
  drop: { x: -0.12, z: 1.52 },
  serve: aabb(-0.98, TOP + 0.16, 1.63, 0.56, 0.42, 0.46),
  bell: { x: -0.55, z: 1.76 },
  scanner: aabb(0.42, TOP + 0.1, 1.64, 0.32, 0.24, 0.32),
  register: { x: 0.98, z: 1.62 },
  ticket: { x: -1.52, z: 1.52 },
  phone: { x: -1.86, z: 1.72 },
  radio: { x: -2.32, z: 1.62 },
  lock: { x: 1.42, z: 1.78 },
  cctv: { x: 1.86, z: 1.56 },
  grill: aabb(-0.85, TOP + 0.14, 3.68, 0.98, 0.24, 0.5),
  fryer: aabb(0.35, TOP + 0.06, 3.68, 0.44, 0.3, 0.42),
  micro: aabb(1.35, TOP + 0.2, 3.7, 0.5, 0.3, 0.38),
  dispenser: { x: 2.36, z: 2.98 },
  /** Light switch, on the back wall between the fryer and the microwave. */
  lights: { x: 0.84, y: 1.62, z: 3.9 },
} as const;
