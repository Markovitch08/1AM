import { aabb } from '../core/util';

/**
 * Store floor plan, in metres. The player stands behind the counter looking down -Z at the front door.
 *
 *   z=-5  glass front, door at x=0
 *   z=-3.2..-1.0  four shelving gondolas, centre aisle open
 *   z=1.3..1.95   front counter
 *   z=1.95..3.15  the player's pit, boxed in by side counters: small enough to work by turning round
 *   z=3.15..3.75  kitchen counter, with the ingredients racked up the wall above it
 */
export const ROOM = { x0: -5.5, x1: 5.5, z0: -5, z1: 3.75, h: 3 };
export const TOP = 0.92;

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}
export const COUNTERS = {
  front: { x: 0, z: 1.625, w: 3.5, d: 0.65 },
  left: { x: -1.45, z: 2.55, w: 0.6, d: 1.2 },
  right: { x: 1.45, z: 2.55, w: 0.6, d: 1.2 },
  kitchen: { x: 0, z: 3.45, w: 3.5, d: 0.6 },
} satisfies Record<string, Rect>;
/** The cupboard under the kitchen counter that opens: left and right edge. */
export const CUPBOARD = { x0: -0.72, x1: 0.18, y0: 0.13, y1: 0.72, z0: 3.15, z1: 3.63 };
/** The gap in the worktop that the microwave and the drinks machine take turns in. */
export const SHAFT = { x0: 0.42, x1: 1.14, z0: 3.17, z1: 3.71 };
/** Counters you can haul yourself over. */
export const VAULTS: Rect[] = [COUNTERS.front, COUNTERS.left, COUNTERS.right];
export const PIT = { x0: -1.15, x1: 1.15, z0: 1.95, z1: 3.15 };
export const inPit = (x: number, z: number) => x > PIT.x0 - 0.3 && x < PIT.x1 + 0.3 && z > PIT.z0 - 0.33 && z < PIT.z1 + 0.3;

export const GONDOLAS: Rect[] = [-3.5, -1.9, 1.9, 3.5].map((x) => ({ x, z: -2.1, w: 0.7, d: 2.2 }));
export const COOLER: Rect = { x: -5.12, z: -2.4, w: 0.72, d: 3.6 };

export const SPAWN = { x: 0, z: 2.55 };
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
  drop: { x: -0.05, z: 1.52 },
  serve: aabb(-0.68, TOP + 0.16, 1.63, 0.56, 0.42, 0.46),
  bell: { x: -0.32, z: 1.8 },
  scanner: aabb(0.4, TOP + 0.1, 1.64, 0.32, 0.24, 0.32),
  register: { x: 0.86, z: 1.62 },
  ticket: { x: -1.24, z: 1.52 },
  phone: { x: -1.34, z: 2.14 },
  radio: { x: -1.52, z: 2.86 },
  lock: { x: 1.24, z: 2.06 },
  cctv: { x: 1.42, z: 1.56 },
  /** Flips the monitor to the next camera. */
  camera: { x: 1.24, z: 1.84 },
  grill: aabb(-0.72, TOP + 0.14, 3.43, 0.8, 0.24, 0.5),
  fryer: aabb(0.17, TOP + 0.06, 3.43, 0.44, 0.3, 0.42),
  micro: aabb(0.72, TOP + 0.2, 3.45, 0.5, 0.3, 0.38),
  dispenser: { x: 0.78, z: 3.47 },
  lever: { x: 1.23, z: 3.3 },
  /** Ingredient rack: first column, first row, and the gaps between them. */
  rack: { x: -1.02, y: 1.25, z: 3.57, dx: 0.27, dy: 0.29 },
  /** Light switch, on the back wall between the rack and the machines. */
  lights: { x: 0.31, y: 1.4, z: 3.65 },
  /** Where the torch and the scan gun live. */
  gun: { x: 0.62, z: 1.82 },
  torch: { x: 1.4, z: 2.4 },
  mirror: { x: 0.08, y: 2.6, z: 3.55 },
} as const;
