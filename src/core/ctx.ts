import type * as THREE from 'three';
import type { Physics } from './physics';
import type { Sfx } from './audio';
import type { Fx } from './fx';
import type { Ui } from './ui';
import type { Store } from '../world/store';
import type { Items } from '../world/items';
import type { Stations } from '../world/stations';
import type { Player } from '../player/player';
import type { Cast } from '../chars/cast';
import type { Director } from '../game/director';
import type { Nav } from '../world/nav';

/** Everything the systems need to reach each other. Filled in once by main.ts at boot. */
export interface Ctx {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  physics: Physics;
  sfx: Sfx;
  fx: Fx;
  ui: Ui;
  store: Store;
  nav: Nav;
  items: Items;
  stations: Stations;
  player: Player;
  cast: Cast;
  director: Director;
  /** Seconds since boot, and the length of this frame (after slow motion). */
  time: number;
  dt: number;
  lowPower: boolean;
}

export const g = {} as Ctx;
