import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { g } from '../core/ctx';
import { at, ball, box, cyl, merge } from '../core/build';
import { matGlow, matProp, uvOf } from '../core/textures';
import { Panel, wrap } from '../core/ui';
import { aabb, clamp, damp, inBox, rand, type Box3, type V3 } from '../core/util';
import type { Hand } from '../player/hand';
import { RECIPES, type Order, type Scan } from '../game/orders';
import { FILL_COLOR, type Fill, type Item } from './items';
import { Cameras } from './cameras';
import { Clues } from './clues';
import { CUPBOARD, SHAFT, SPOT, TOP } from './layout';
import { lit } from './light';
import { Lever, Lift, RISE } from './lift';
import { Swing } from './swing';

/** Where the three drinks come out. */
const TAP_X = [0.23, 0, -0.23].map((d) => SPOT.dispenser.x + d);
const TAP_Z = SPOT.dispenser.z - 0.16;

/** A physical push button: touch it with a hand (or click it on desktop). */
export class Button {
  mesh: THREE.Mesh;
  private inside = new Set<object>();
  private t = 0;
  enabled = true;
  constructor(
    readonly pos: THREE.Vector3,
    readonly radius: number,
    geo: THREE.BufferGeometry,
    readonly onPress: () => void,
    /** Direction the cap sinks when pressed. */
    private readonly dir = new THREE.Vector3(0, -1, 0),
    private readonly label = '',
    parent: THREE.Object3D = g.scene,
  ) {
    this.mesh = new THREE.Mesh(geo, matProp);
    this.mesh.position.copy(pos);
    parent.add(this.mesh);
  }
  /** What desktop players are told it does. */
  get hint() {
    return this.label;
  }
  press() {
    if (!this.enabled || this.t > 0.4) return;
    this.t = 1;
    g.sfx.click(this.pos);
    this.onPress();
  }
  touch(h: Hand, p: V3) {
    const near = Math.hypot(p.x - this.pos.x, p.y - this.pos.y, p.z - this.pos.z) < this.radius;
    if (near && !this.inside.has(h)) {
      this.inside.add(h);
      if (this.enabled) h.pulse(0.6, 40);
      this.press();
    } else if (!near) this.inside.delete(h);
  }
  update(dt: number) {
    this.t = Math.max(0, this.t - dt * 4);
    this.mesh.position.copy(this.pos).addScaledVector(this.dir, this.t * 0.015);
  }
}

/** An on/off dial. Works like any other button, and shows which way it is turned. */
export class Dial extends Button {
  on = true;
  private turn = 0;
  constructor(pos: THREE.Vector3, r: number, readonly machine: string) {
    super(
      pos,
      0.062,
      merge(at(cyl(r, r * 1.12, 0.034, 0xb4532f, 14), 0, 0, 0, Math.PI / 2), at(box(r * 0.34, r * 1.9, 0.02, 0x23272b, 0.004), 0, 0, -0.022), at(box(0.006, r * 0.8, 0.004, 0xfff6e0), 0, r * 0.52, -0.034)),
      () => this.set(!this.on),
      new THREE.Vector3(0, 0, 1),
    );
  }
  get hint() {
    return `${this.machine} ${this.on ? 'off' : 'on'}`;
  }
  set(on: boolean) {
    this.on = on;
    if (!on) g.sfx.spray(this.pos);
    else g.fx.emit('spark', { x: this.pos.x, y: TOP + 0.05, z: 3.37 }, 5, 0x7fb8ff, 1);
  }
  update(dt: number) {
    super.update(dt);
    // Straight up is off. The player looks at it from -Z.
    this.turn += ((this.on ? -1.9 : 0) - this.turn) * damp(16, dt);
    this.mesh.rotation.z = this.turn;
  }
}

interface Bin {
  id: string;
  zone: Box3;
  pos: THREE.Vector3;
}

export class Stations {
  buttons: Button[] = [];
  bins: Bin[] = [];
  scans: Scan[] = [];
  order: { name: string; order: Order; patience: number } | null = null;
  private screen = new Panel(0.34, 0.24, 256, 180);
  private pole = new Panel(0.3, 0.1, 192, 64);
  private ticket = new Panel(0.45, 0.575, 432, 552);
  private ticketKey = '?';
  private drawer: THREE.Mesh;
  private drawerOpen = 0;
  private drawerWant = 0;
  private microDoor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Everything with a hinge. The microwave's comes first. */
  doors: (Swing | Lever)[] = [];
  /** The microwave rides on the bottom of this, the drinks machine on top. */
  lift = new Lift();
  private parked = new Panel(0.62, 0.2, 310, 100);
  private parkedText = '';
  private taps: Button[] = [];
  private go!: Button;
  private door!: Swing;
  grill: Dial;
  fryer: Dial;
  /** How hot each has got, 0 to 1. */
  private grillHeat = 1;
  private oilHeat = 1;
  private lamps: THREE.InstancedMesh;
  private clock = new Panel(0.1, 0.036, 96, 36);
  private clockText = '';
  private heat: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private heatNow = 0;
  private oilTex: THREE.CanvasTexture;
  private oilT = 0;
  private micro = { on: false, t: 0, shut: false };
  private pour: { fill: Fill; t: number; x: number; z: number } | null = null;
  private lockLamp: THREE.Mesh;
  cameras: Cameras;
  clues = new Clues();
  private alarm: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private beam: THREE.Mesh;
  private beamT = 0;
  private hotT = 0;
  private msgT = 0;
  bellAt = new THREE.Vector3(SPOT.bell.x, TOP + 0.05, SPOT.bell.z);
  regAt = new THREE.Vector3(SPOT.register.x, TOP + 0.2, SPOT.register.z);

  constructor() {
    const p: THREE.BufferGeometry[] = [];
    const Y = TOP;
    const solid = (x: number, y: number, z: number, w: number, h: number, d: number) => g.physics.staticBox(x, y, z, w, h, d);

    // Serving mat, scanner glass, drop zone marks. All but flush: things rest on the counter itself, and a banknote is thin.
    p.push(at(box(0.54, 0.012, 0.42, 0x23272b, 0.004), -0.68, Y - 0.004, 1.63), at(box(0.5, 0.014, 0.38, 0xef6a3d), -0.68, Y - 0.004, 1.63), at(box(0.46, 0.016, 0.34, 0x2f353a), -0.68, Y - 0.004, 1.63));
    p.push(at(box(0.36, 0.012, 0.36, 0x9aa7ab, 0.004), 0.4, Y - 0.004, 1.64), at(box(0.27, 0.016, 0.27, 0x0d1417), 0.4, Y - 0.004, 1.64));
    const glow: THREE.BufferGeometry[] = [];
    for (const r of [0, Math.PI / 4, -Math.PI / 4]) glow.push(at(box(0.24, 0.002, 0.008, 0xff2a2a), 0.4, Y + 0.0035, 1.64, 0, r));

    // Register.
    const R = SPOT.register;
    p.push(at(box(0.42, 0.13, 0.4, [0x2a3338, 0x4b575d], 0.012), R.x, Y + 0.065, R.z - 0.02), at(box(0.38, 0.05, 0.22, 0x59656b, 0.01), R.x, Y + 0.15, R.z + 0.02, -0.25), at(box(0.38, 0.28, 0.03, 0x23272b, 0.01), R.x, Y + 0.35, R.z - 0.1, -0.22));
    for (let i = 0; i < 12; i++) p.push(at(box(0.036, 0.014, 0.026, [0xf4efe2, 0xf3c51b, 0xef6a3d][Math.floor(i / 4) % 3], 0.004), R.x - 0.13 + (i % 4) * 0.05, Y + 0.185 - Math.floor(i / 4) * 0.011, R.z - 0.02 + Math.floor(i / 4) * 0.04, 0.25));
    solid(R.x, Y + 0.1, R.z - 0.02, 0.42, 0.2, 0.4);
    this.screen.mesh.position.set(R.x, Y + 0.355, R.z - 0.081);
    this.screen.mesh.rotation.x = -0.22;
    this.pole.mesh.position.set(R.x, Y + 0.5, R.z - 0.16);
    this.pole.mesh.rotation.y = Math.PI;
    p.push(at(box(0.34, 0.13, 0.03, 0x23272b, 0.008), R.x, Y + 0.5, R.z - 0.14), at(cyl(0.012, 0.012, 0.3, 0x59656b, 8), R.x, Y + 0.3, R.z - 0.15));
    g.scene.add(this.screen.mesh, this.pole.mesh);
    this.drawer = new THREE.Mesh(merge(at(box(0.38, 0.09, 0.02, 0x59656b, 0.006), 0, 0, 0.17), at(box(0.36, 0.01, 0.32, 0x8b979b), 0, -0.035), at(box(0.01, 0.06, 0.3, 0x8b979b), -0.06, -0.01), at(box(0.01, 0.06, 0.3, 0x8b979b), 0.06, -0.01), at(box(0.09, 0.02, 0.012, 0xc9d2d6), 0, 0, 0.185)), matProp);
    g.scene.add(this.drawer);

    // Order ticket on a stand.
    const T = SPOT.ticket;
    p.push(at(box(0.49, 0.615, 0.02, 0x23272b, 0.006), T.x, Y + 0.42, T.z - 0.02, -0.12), at(cyl(0.015, 0.015, 0.14, 0x59656b, 8), T.x, Y + 0.07, T.z - 0.02), at(cyl(0.09, 0.1, 0.015, 0x59656b, 14), T.x, Y + 0.008, T.z - 0.02));
    this.ticket.mesh.position.set(T.x, Y + 0.42, T.z - 0.007);
    this.ticket.mesh.rotation.x = -0.12;
    g.scene.add(this.ticket.mesh);

    // Phone cradle, scan gun stand.
    p.push(at(box(0.22, 0.05, 0.16, 0x7d141c, 0.012), SPOT.phone.x, Y + 0.025, SPOT.phone.z), at(box(0.1, 0.02, 0.09, 0xf4efe2, 0.006), SPOT.phone.x, Y + 0.05, SPOT.phone.z));
    p.push(at(cyl(0.05, 0.06, 0.04, 0x23272b, 12), SPOT.gun.x, Y + 0.02, SPOT.gun.z), at(cyl(0.012, 0.012, 0.09, 0x59656b, 8), SPOT.gun.x, Y + 0.06, SPOT.gun.z + 0.02));

    // Ingredients, racked up the wall over the grill. Meat at the bottom, nearest the heat; the wet stuff above it.
    const K = SPOT.rack;
    const shelves: [string, number][][] = [[['patty', 0xd8705f], ['sausage', 0xe79a86], ['bun', 0xdd9c50], ['hbun', 0xe0a45a]], [['tomato', 0xd8362a], ['lettuce', 0x7cc14a], ['cheese', 0xf7b52c], ['cup', 0x0f7f78], ['potato', 0xc39c66]]];
    shelves.forEach((row, r) => {
      row.forEach(([id, c], i) => this.addBin(id, K.x + i * K.dx, K.y + r * K.dy, K.z, p, c));
      const w = row.length * K.dx + 0.02;
      p.push(at(box(w, 0.016, 0.22, 0x59656b, 0.004), K.x + ((row.length - 1) * K.dx) / 2, K.y + r * K.dy - 0.01, K.z));
    });
    for (const x of [K.x - 0.145, K.x + 3 * K.dx + 0.135]) p.push(at(box(0.016, 0.52, 0.03, 0x59656b), x, K.y + 0.16, K.z + 0.09));

    // Drinks machine. It rides above the microwave, so it is built a floor up.
    const D = SPOT.dispenser;
    const U = Y + RISE;
    const lp: THREE.BufferGeometry[] = [];
    const ride = (x: number, y: number, z: number, w: number, h: number, d: number) => this.lift.solid(x, y, z, w, h, d);
    lp.push(at(box(0.7, 0.6, 0.3, [0x2a3338, 0x59656b], 0.02), D.x, U + 0.3, D.z + 0.06), at(box(0.7, 0.05, 0.3, 0xef6a3d, 0.02), D.x, U + 0.62, D.z + 0.06), at(box(0.7, 0.03, 0.3, 0x59656b, 0.004), D.x, U - 0.015, D.z - 0.15), at(box(0.62, 0.006, 0.24, 0x14181a), D.x, U + 0.0005, D.z - 0.15), at(box(0.7, 0.1, 0.1, 0x59656b, 0.015), D.x, U + 0.42, D.z - 0.12));
    ride(D.x, U + 0.3, D.z + 0.06, 0.7, 0.6, 0.3);
    ride(D.x, U - 0.015, D.z - 0.15, 0.7, 0.03, 0.3);
    ride(D.x, U + 0.42, D.z - 0.12, 0.7, 0.1, 0.1);
    (['coffee', 'cola', 'slush'] as const).forEach((f, i) => {
      const x = TAP_X[i];
      lp.push(at(cyl(0.014, 0.018, 0.07, 0xc9d2d6, 8), x, U + 0.34, TAP_Z), at(box(0.17, 0.13, 0.01, FILL_COLOR[f]), x, U + 0.54, D.z - 0.095));
      const b = new Button(new THREE.Vector3(x, U + 0.42, TAP_Z - 0.025), 0.075, at(cyl(0.032, 0.036, 0.03, [0x8a5a2a, 0xc3202b, 0x36c6f0][i], 14), 0, 0, 0, Math.PI / 2), () => this.dispense(f, x, TAP_Z), new THREE.Vector3(0, 0, 1), f);
      this.taps.push(b);
      this.buttons.push(b);
    });

    // Grill, fryer, microwave along the back.
    const gr = SPOT.grill;
    const gx = (gr.min.x + gr.max.x) / 2;
    p.push(at(box(0.84, 0.05, 0.54, 0x59656b, 0.01), gx, Y + 0.015, 3.43), at(box(0.76, 0.012, 0.46, 0x1b1e20), gx, Y + 0.042, 3.43), at(box(0.82, 0.09, 0.03, 0x8b979b), gx, Y + 0.08, 3.69));
    solid(gx, Y + 0.024, 3.43, 0.84, 0.048, 0.54);
    // Everything on the plate itself is flush: patties have to lie flat.
    for (let i = 0; i < 9; i++) p.push(at(box(0.034, 0.002, 0.44, 0x2c3134), gx - 0.336 + i * 0.084, Y + 0.0482, 3.43));
    for (const [x, z, w, d, r] of [[-0.3, 0.1, 0.12, 0.07, 0.4], [0.1, -0.08, 0.16, 0.05, -0.3], [0.32, 0.12, 0.08, 0.09, 1.1], [-0.12, 0.16, 0.1, 0.03, 0.1], [0.24, -0.15, 0.06, 0.05, 0.8]]) p.push(at(cyl(w / 2, w / 2, 0.0015, 0x4a2f16, 9).scale(1, 1, d / w), gx + x, Y + 0.0495, 3.43 + z, 0, r));
    // Raised lip, drip gutter, scorched splashback.
    for (const k of [-1, 1]) p.push(at(box(0.022, 0.05, 0.5, 0x9aa7ab, 0.006), gx + k * 0.41, Y + 0.06, 3.44));
    p.push(at(box(0.76, 0.006, 0.03, 0x3a2a18), gx, Y + 0.043, 3.185), at(box(0.82, 0.2, 0.014, [0x6b5a48, 0xaab4b6], 0.004), gx, Y + 0.14, 3.674));
    for (const [x, y, w, h] of [[-0.26, 0.13, 0.2, 0.1], [0.04, 0.11, 0.26, 0.07], [0.29, 0.14, 0.13, 0.13]]) p.push(at(box(w, h, 0.004, [0x3a2616, 0x8a7a68]), gx + x, Y + y, 3.666));
    p.push(at(box(0.82, 0.13, 0.02, [0x59656b, 0x8b979b], 0.004), gx, Y - 0.07, 3.144));
    // Dial plate: off at the top, on round to the right.
    p.push(at(cyl(0.062, 0.064, 0.006, 0x23272b, 18), gx, Y - 0.07, 3.132, Math.PI / 2));
    for (let n = 0; n < 6; n++) p.push(at(at(box(0.004, 0.01, 0.002, n ? 0xef6a3d : 0xf4efe2), 0, 0.054), gx, Y - 0.07, 3.128, 0, 0, -n * 0.38));
    // Hot bars between the ridges, brighter the busier it is.
    const heat: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) heat.push(at(box(0.012, 0.0015, 0.4, i % 3 ? 0xff5a1a : 0xff8a2a), gx - 0.294 + i * 0.084, Y + 0.0487, 3.44));
    const fr = SPOT.fryer;
    const fx = (fr.min.x + fr.max.x) / 2;
    p.push(...[-1, 1].map((s) => at(box(0.03, 0.1, 0.44, 0x8b979b), fx + s * 0.225, Y + 0.05, 3.43)), ...[-1, 1].map((s) => at(box(0.48, 0.1, 0.03, 0x8b979b), fx, Y + 0.05, 3.43 + s * 0.215)));
    for (const s of [-1, 1]) {
      solid(fx + s * 0.225, Y + 0.05, 3.43, 0.03, 0.1, 0.44);
      solid(fx, Y + 0.05, 3.43 + s * 0.215, 0.48, 0.1, 0.03);
    }
    // Rolled rim, control strip and one battered basket sitting in it.
    for (const s of [-1, 1]) p.push(at(cyl(0.019, 0.019, 0.47, 0xb4c0c4, 8), fx + s * 0.225, Y + 0.1, 3.43, Math.PI / 2), at(cyl(0.019, 0.019, 0.48, 0xb4c0c4, 8), fx, Y + 0.1, 3.43 + s * 0.215, 0, 0, Math.PI / 2));
    p.push(at(box(0.48, 0.13, 0.02, [0x59656b, 0x8b979b], 0.004), fx, Y - 0.07, 3.144), at(box(0.12, 0.035, 0.008, 0x14181a), fx - 0.1, Y - 0.07, 3.131));
    this.grill = new Dial(new THREE.Vector3(gx, Y - 0.07, 3.122), 0.042, 'grill');
    this.fryer = new Dial(new THREE.Vector3(fx + 0.06, Y - 0.07, 3.122), 0.034, 'fryer');
    this.buttons.push(this.grill, this.fryer);
    // A pilot lamp each.
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 2);
    [gx + 0.12, fx + 0.17].forEach((x, i) => this.lamps.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, Y - 0.07, 3.131)));
    this.lamps.frustumCulled = false;
    g.scene.add(this.lamps);
    const wire = 0xa8b2b4;
    for (const s of [-1, 1]) {
      p.push(at(box(0.007, 0.007, 0.35, wire), fx + s * 0.185, Y + 0.092, 3.43), at(box(0.37, 0.007, 0.007, wire), fx, Y + 0.092, 3.43 + s * 0.175));
      p.push(at(box(0.005, 0.005, 0.35, wire), fx + s * 0.18, Y + 0.058, 3.43), at(box(0.36, 0.005, 0.005, wire), fx, Y + 0.058, 3.43 + s * 0.17));
      for (let i = 0; i < 8; i++) p.push(at(box(0.004, 0.062, 0.004, wire), fx + s * 0.182, Y + 0.062, 3.43 - 0.16 + i * 0.0457), at(box(0.004, 0.062, 0.004, wire), fx - 0.165 + i * 0.047, Y + 0.062, 3.43 + s * 0.172));
      p.push(at(box(0.006, 0.006, 0.14, wire), fx + s * 0.02, Y + 0.115, 3.205, -0.25));
    }
    p.push(at(box(0.055, 0.026, 0.13, 0x23272b, 0.01), fx, Y + 0.14, 3.1, -0.25));
    this.heat = new THREE.Mesh(merge(...heat), new THREE.MeshBasicMaterial({ vertexColors: true }));
    // Oil: three frames of bubbles, played faster when something is in it.
    const ob = document.createElement('canvas');
    ob.width = 128 * 3;
    ob.height = 128;
    const oc = ob.getContext('2d')!;
    for (let f = 0; f < 3; f++) {
      oc.fillStyle = '#c98a1e';
      oc.fillRect(f * 128, 0, 128, 128);
      for (let i = 0; i < 70; i++) {
        const r = 2 + ((i * 5 + f * 3) % 6);
        const x = 9 + ((i * 47 + f * 29) % 110);
        const y = 9 + ((i * 71 + f * 13) % 110);
        oc.fillStyle = i % 3 ? '#e6ae3a' : '#a86a12';
        oc.beginPath();
        oc.arc(f * 128 + x, y, r, 0, 7);
        oc.fill();
        oc.fillStyle = '#ffe9a0';
        oc.fillRect(f * 128 + x - r * 0.4, y - r * 0.5, 2, 2);
      }
    }
    this.oilTex = new THREE.CanvasTexture(ob);
    this.oilTex.colorSpace = THREE.SRGBColorSpace;
    this.oilTex.magFilter = THREE.NearestFilter;
    this.oilTex.repeat.x = 1 / 3;
    const oil = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.4).rotateX(-Math.PI / 2), lit(new THREE.MeshLambertMaterial({ map: this.oilTex, emissive: 0x3a2200 })));
    oil.position.set(fx, Y + 0.03, 3.43);
    g.scene.add(oil, this.heat);
    const m = SPOT.micro;
    const mx = (m.min.x + m.max.x) / 2;
    lp.push(at(box(0.7, 0.03, 0.42, 0xd5dbdd, 0.008), mx + 0.06, Y + 0.035, 3.47), at(box(0.7, 0.03, 0.42, 0xd5dbdd, 0.008), mx + 0.06, Y + 0.365, 3.47), at(box(0.03, 0.33, 0.42, 0xd5dbdd), mx - 0.275, Y + 0.2, 3.47), at(box(0.15, 0.33, 0.42, 0xb9c4c8, 0.008), mx + 0.335, Y + 0.2, 3.47), at(box(0.52, 0.3, 0.02, 0x3a4348), mx, Y + 0.2, 3.67));
    ride(mx + 0.06, Y + 0.025, 3.47, 0.7, 0.05, 0.42);
    ride(mx + 0.06, Y + 0.365, 3.47, 0.7, 0.03, 0.42);
    ride(mx - 0.275, Y + 0.2, 3.47, 0.03, 0.33, 0.42);
    ride(mx + 0.335, Y + 0.2, 3.47, 0.15, 0.33, 0.42);
    // Inside: dingy walls, a turntable, a stain nobody will talk about.
    lp.push(at(box(0.004, 0.29, 0.4, 0x9a9684), mx - 0.258, Y + 0.2, 3.47), at(box(0.004, 0.29, 0.4, 0x9a9684), mx + 0.258, Y + 0.2, 3.47), at(box(0.51, 0.004, 0.4, 0x8a8674), mx, Y + 0.348, 3.47));
    lp.push(at(cyl(0.165, 0.165, 0.003, 0xbfe0e2, 20), mx, Y + 0.0505, 3.46), at(cyl(0.13, 0.13, 0.0036, 0x9cc6ca, 20), mx, Y + 0.0505, 3.46), at(cyl(0.05, 0.05, 0.0044, 0x8a4a1c, 8), mx + 0.06, Y + 0.0505, 3.42));
    // Outside: feet, vents, a panel of buttons that have never been used, and a handle.
    for (const q of [-0.24, 0.36]) lp.push(at(cyl(0.02, 0.024, 0.02, 0x23272b, 8), mx + q, Y + 0.01, 3.3));
    for (let i = 0; i < 6; i++) lp.push(at(box(0.26, 0.004, 0.012, 0x7c888c), mx, Y + 0.381, 3.41 + i * 0.03));
    lp.push(at(box(0.132, 0.3, 0.006, 0x23272b, 0.003), mx + 0.335, Y + 0.2, 3.259), at(box(0.108, 0.042, 0.004, 0x061410), mx + 0.335, Y + 0.315, 3.256));
    for (let i = 0; i < 9; i++) lp.push(at(box(0.026, 0.02, 0.006, i === 4 ? 0xef6a3d : 0xd5dbdd, 0.003), mx + 0.372 - (i % 3) * 0.037, Y + 0.265 - Math.floor(i / 3) * 0.029, 3.254));
    this.clock.mesh.position.set(mx + 0.335, Y + 0.315, 3.5025);
    this.clock.mesh.rotation.y = Math.PI;
    this.lift.root.add(this.clock.mesh);
    // The door swings on its left-hand edge and shuts itself when the machine runs.
    const dw = 0.55;
    const slab = (w: number, h: number, x: number, y: number) => at(box(w, h, 0.02, 0xd5dbdd, 0.005), x, y);
    const door = merge(slab(dw, 0.045, dw / 2, 0.143), slab(dw, 0.045, dw / 2, -0.143), slab(0.05, 0.25, 0.025, 0), slab(0.07, 0.25, dw - 0.035, 0), at(cyl(0.01, 0.01, 0.2, 0x59656b, 8), dw - 0.035, 0, -0.035), at(box(0.014, 0.014, 0.03, 0x59656b), dw - 0.035, 0.09, -0.02), at(box(0.014, 0.014, 0.03, 0x59656b), dw - 0.035, -0.09, -0.02));
    this.doors.push((this.door = new Swing('microwave door', new THREE.Vector3(mx - 0.285, Y + 0.2, 3.25), dw, 0.33, 1, 2.75, door, new THREE.Vector3(dw - 0.035, 0, -0.035))));
    this.microDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.25).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a2422, transparent: true, opacity: 0.55, toneMapped: false, side: THREE.DoubleSide }));
    this.microDoor.position.set(0.265, 0, 0);
    this.door.root.add(this.microDoor);
    lp.push(at(box(0.7, 0.02, 0.52, 0xb9b4a4), 0.78, Y - 0.012, 3.44));
    ride(0.78, Y - 0.012, 3.44, 0.7, 0.02, 0.52);
    this.lift.root.add(new THREE.Mesh(merge(...lp), matProp));
    // Hood over the shaft, so whatever is up there cannot be got at, and the lever beside it.
    const S = SHAFT;
    const sx = (S.x0 + S.x1) / 2;
    const sw = S.x1 - S.x0 + 0.04;
    p.push(at(box(sw, 0.72, 0.02, [0x59656b, 0xaab4b6], 0.004), sx, 2.02, 3.17), at(box(sw, 0.02, 0.58, 0x8b979b), sx, 2.38, 3.45));
    for (const k of [-1, 1]) p.push(at(box(0.02, 0.72, 0.58, [0x59656b, 0x9aa7ab]), sx + (k * sw) / 2, 2.02, 3.45), at(box(0.014, 0.74, 0.02, 0x59656b), sx + (k * sw) / 2, Y + 0.37, 3.7));
    solid(sx, 2.02, 3.17, sw, 0.72, 0.02);
    this.parked.mesh.position.set(sx, 1.79, 3.155);
    this.parked.mesh.rotation.y = Math.PI;
    g.scene.add(this.parked.mesh);
    const V = SPOT.lever;
    p.push(at(box(0.1, 0.1, 0.12, 0xffffff, 0.006, uvOf('hazard')), V.x, Y + 0.05, V.z));
    solid(V.x, Y + 0.05, V.z, 0.1, 0.1, 0.12);

    // Cupboards under the worktop, and tiles behind it.
    for (const [x, w] of [[-1.23, 0.98], [0.79, 1.18]]) {
      p.push(at(box(w, 0.6, 0.016, [0x9a978c, 0xd2cdbd], 0.006), x, 0.42, 3.145), at(box(w - 0.12, 0.48, 0.006, [0x8c897f, 0xc0bbab], 0.003), x, 0.42, 3.137), at(box(0.16, 0.014, 0.02, 0x59656b, 0.004), x, 0.67, 3.128));
    }
    p.push(at(box(0.9, 0.05, 0.03, 0x8b979b), -0.27, 0.75, 3.155));
    // The one that opens.
    const cw = (CUPBOARD.x1 - CUPBOARD.x0) / 2 - 0.004;
    for (const s of [1, -1] as const) {
      const leaf = merge(at(box(cw, 0.6, 0.016, [0x9a978c, 0xd2cdbd], 0.006), (s * cw) / 2), at(box(cw - 0.1, 0.48, 0.006, [0x8c897f, 0xc0bbab], 0.003), (s * cw) / 2, 0, -0.01), at(box(0.016, 0.13, 0.022, 0x59656b, 0.004), s * (cw - 0.035), 0.18, -0.02));
      this.doors.push(new Swing('cupboard', new THREE.Vector3(s > 0 ? CUPBOARD.x0 : CUPBOARD.x1, 0.42, 3.145), cw, 0.6, s, 2.1, leaf, new THREE.Vector3(s * (cw - 0.035), 0.18, -0.03)));
    }
    this.doors.push(new Lever(new THREE.Vector3(V.x, Y + 0.08, V.z), 0.34, () => this.swap()));
    // Light switch.
    const L = SPOT.lights;
    p.push(at(box(0.1, 0.14, 0.014, 0x3a3428, 0.004), L.x, L.y, L.z));
    this.buttons.push(
      new Button(new THREE.Vector3(L.x, L.y, L.z - 0.014), 0.075, box(0.034, 0.06, 0.022, 0xf4efe2, 0.004), () => {
        g.store.lightsOn = !g.store.lightsOn;
        g.sfx.metal(L, 0.25);
      }, new THREE.Vector3(0, 0, 1), 'lights'),
    );
    for (let r = 0; r < 4; r++) {
      p.push(at(box(2.16, 0.004, 0.003, 0x75827f), -0.68, Y + 0.13 + r * 0.11, 3.679));
      for (let i = 0; i < 11; i++) p.push(at(box(0.004, 0.11, 0.003, 0x75827f), -1.76 + i * 0.21 + (r % 2) * 0.1, Y + 0.185 + r * 0.11, 3.679));
    }
    this.buttons.push((this.go = new Button(new THREE.Vector3(mx + 0.335, Y + 0.12, 3.25), 0.075, at(cyl(0.032, 0.036, 0.025, 0x3fae5a, 14), 0, 0, 0, Math.PI / 2), () => this.startMicro(), new THREE.Vector3(0, 0, 1), 'microwave')));

    // Bell, void key, door lock.
    p.push(at(cyl(0.06, 0.068, 0.018, 0x23272b, 16), SPOT.bell.x, Y + 0.009, SPOT.bell.z));
    this.buttons.push(
      new Button(this.bellAt, 0.095, merge(at(ball(0.052, 0xf3c51b, 1, 0.8, 1, 14), 0, 0), at(cyl(0.009, 0.009, 0.03, 0xc9d2d6, 8), 0, 0.05)), () => {
        g.sfx.bell(this.bellAt);
        g.director.bell();
      }, undefined, 'finish the sale'),
      new Button(new THREE.Vector3(R.x + 0.14, Y + 0.2, R.z + 0.09), 0.05, box(0.06, 0.025, 0.04, 0xc3202b, 0.006), () => {
        if (this.scans.length) g.sfx.beep(this.regAt, false);
        this.scans = [];
        this.drawScreen();
      }, undefined, 'void'),
    );
    const LK = SPOT.lock;
    p.push(at(box(0.15, 0.05, 0.15, 0xffffff, 0.006, uvOf('hazard')), LK.x, Y + 0.025, LK.z));
    this.buttons.push(new Button(new THREE.Vector3(LK.x, Y + 0.07, LK.z), 0.085, cyl(0.045, 0.05, 0.045, 0xc81e1e, 16), () => this.toggleLock(), undefined, 'door lock'));
    this.lockLamp = new THREE.Mesh(at(ball(0.014, 0xffffff), LK.x + 0.055, Y + 0.056, LK.z - 0.055), new THREE.MeshBasicMaterial({ color: 0x35d063, toneMapped: false }));
    g.scene.add(this.lockLamp);

    // Security monitor.
    const C = SPOT.cctv;
    const mon = merge(at(box(0.44, 0.36, 0.3, [0x6e6a5c, 0xa39e8a], 0.02), 0, 0, -0.16), at(box(0.38, 0.3, 0.02, 0x14181a), 0, 0.01, 0));
    const mm = new THREE.Mesh(mon, matProp);
    mm.position.set(C.x, Y + 0.2, C.z);
    mm.rotation.set(-0.06, -0.42, 0, 'YXZ');
    solid(C.x, Y + 0.18, C.z - 0.1, 0.42, 0.36, 0.32);
    g.scene.add(mm);
    this.cameras = new Cameras(mm);
    // The button that flips it, with a lamp for when one of the other cameras has something moving on it.
    const F = SPOT.camera;
    p.push(at(box(0.13, 0.03, 0.11, 0x23272b, 0.006), F.x, Y + 0.015, F.z));
    this.buttons.push(new Button(new THREE.Vector3(F.x - 0.012, Y + 0.042, F.z), 0.075, at(box(0.07, 0.03, 0.06, 0x2c8f86, 0.008), 0, 0), () => this.cameras.next(), undefined, 'next camera'));
    this.alarm = new THREE.Mesh(at(ball(0.012, 0xffffff), F.x + 0.045, Y + 0.036, F.z), new THREE.MeshBasicMaterial({ color: 0x2a0808, toneMapped: false }));
    g.scene.add(this.alarm);
    const ring = new THREE.Mesh(merge(at(cyl(0.3, 0.3, 0.03, 0xef6a3d, 28), 0, 0, -0.03, Math.PI / 2), at(box(0.04, 0.04, 0.16, 0x3a4348), 0, 0, -0.1)), matProp);
    ring.position.copy(this.cameras.mirror.position);
    ring.quaternion.copy(this.cameras.mirror.quaternion);
    g.scene.add(ring);
    // The torch stands on its head.
    const Tq = SPOT.torch;
    p.push(at(cyl(0.045, 0.055, 0.03, 0x23272b, 12), Tq.x, Y + 0.015, Tq.z));

    this.beam = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 1).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false }));
    this.beam.visible = false;
    g.scene.add(this.beam);

    // Names on things, lying flat along the edge nearest the player. One texture, one draw call.
    const names: [string, number, number, number][] = [
      ['ORDERS HERE', -0.68, 1.76, 0],
      ['SCAN', 0.4, 1.855, 0],
      ['GRILL', gx + 0.24, 3.14, Math.PI],
      ['FRYER', fx, 3.175, Math.PI],
    ];
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 80 * names.length;
    const cx = cv.getContext('2d')!;
    cx.font = '54px Bungee';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    const quads = names.map(([text, x, z, turn], i) => {
      cx.fillStyle = turn || text === 'SCAN' ? '#23272b' : '#ef6a3d';
      cx.fillText(text, 256, 80 * i + 44, 500);
      const q = new THREE.PlaneGeometry(0.3, 0.047);
      const uv = q.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / names.length);
      return q.rotateX(-Math.PI / 2).rotateY(turn).translate(x, Y + (i ? 0.003 : 0.0055), z);
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    g.scene.add(new THREE.Mesh(mergeGeometries(quads), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));

    const mesh = new THREE.Mesh(merge(...p), matProp);
    mesh.castShadow = mesh.receiveShadow = true;
    g.scene.add(mesh, new THREE.Mesh(merge(...glow), matGlow));
    this.drawScreen();
    this.setOrder(null);
  }

  /** An open-topped box of something, tipped toward the cook. */
  private addBin(id: string, x: number, y: number, z: number, p: THREE.BufferGeometry[], c: number) {
    const [w, h, d] = [0.24, 0.1, 0.21];
    p.push(at(box(w, 0.01, d, 0x3a4348), x, y + 0.005, z), at(box(w - 0.03, h * 0.62, d - 0.03, c, 0.015), x, y + h * 0.31, z));
    for (const s of [-1, 1]) p.push(at(box(0.014, h, d, 0x9aa7ab), x + (s * w) / 2, y + h / 2, z), at(box(w, s < 0 ? h * 0.72 : h, 0.014, 0x9aa7ab), x, y + (s < 0 ? h * 0.36 : h / 2), z + (s * d) / 2));
    // A few dummy items so each bin reads at a glance. Cups lie down: there is no headroom.
    const lying = id === 'cup';
    const heap = [[-0.05, -0.07, 0.3], [0.05, 0.05, -0.4], [-0.03, 0.08, 1.1], [0.05, -0.06, 2]];
    for (const [dx, dz, r] of heap) p.push(at(g.items.sample(id), x + dx, y + h * 0.62 + (lying ? 0.03 : 0.014), z + (dz * d) / 0.3, lying ? Math.PI / 2 : -0.2, r));
    g.physics.staticBox(x, y + h / 2, z, w, h, d);
    this.bins.push({ id, zone: aabb(x, y + 0.11, z - 0.04, w + 0.03, 0.24, d + 0.1), pos: new THREE.Vector3(x, y + 0.09, z - 0.03) });
  }

  binAt(p: V3): Bin | null {
    return this.bins.find((b) => inBox(p, b.zone)) ?? null;
  }

  // ---- Checkout ----
  private inScan = new Set<Item>();
  scan(it: Item, silent = false) {
    if (it.def.price === undefined) {
      if (!silent) g.sfx.beep(this.regAt, false);
      return;
    }
    // Waving one thing about over the glass is still one thing.
    const again = g.time - it.scannedAt < 2.5;
    it.scannedAt = g.time;
    if (again) return;
    this.scans.push({ id: it.def.id, price: it.def.price });
    g.sfx.beep(it.pos);
    this.drawScreen();
    g.director.scanned();
  }
  resetSale() {
    this.scans = [];
    this.drawScreen();
  }
  private drawScreen(msg?: string) {
    const total = this.scans.reduce((s, x) => s + x.price, 0);
    this.screen.draw((c, w, h) => {
      c.fillStyle = '#06251c';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#5dffb0';
      c.textBaseline = 'middle';
      c.font = '26px VT323';
      if (msg) {
        c.textAlign = 'center';
        wrap(c, msg, w - 20).forEach((l, i) => c.fillText(l, w / 2, 50 + i * 27));
        return;
      }
      if (!this.scans.length) {
        c.textAlign = 'center';
        c.fillText('SCAN ITEMS', w / 2, 60);
        c.fillText('THEN HIT THE BELL', w / 2, 92);
      }
      const show = this.scans.slice(-5);
      show.forEach((s, i) => {
        c.textAlign = 'left';
        c.fillText(s.id.toUpperCase(), 12, 20 + i * 24);
        c.textAlign = 'right';
        c.fillText(s.price.toFixed(2), w - 12, 20 + i * 24);
      });
      c.fillRect(8, h - 42, w - 16, 2);
      c.font = '38px VT323';
      c.textAlign = 'left';
      c.fillText('TOTAL', 12, h - 20);
      c.textAlign = 'right';
      c.fillText(`$${total.toFixed(2)}`, w - 12, h - 20);
    });
    this.pole.draw((c, w, h) => {
      c.fillStyle = '#0c0f10';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#5dffb0';
      c.font = '44px VT323';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(msg ? '????' : `$${total.toFixed(2)}`, w / 2, h / 2 + 2);
    });
  }
  get pouring() {
    return !!this.pour;
  }
  openDrawer() {
    this.drawerWant = 1;
  }

  setOrder(o: Stations['order']) {
    this.order = o;
    const key = o ? `${o.name}|${o.order.products}|${o.order.food}|${Math.round(o.patience * 12)}` : '';
    if (key === this.ticketKey) return;
    this.ticketKey = key;
    this.ticket.draw((c, W, H) => {
      const [w, h] = [288, 368];
      c.scale(W / w, H / h);
      c.fillStyle = '#fbf6e4';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ef6a3d';
      c.fillRect(0, 0, w, 50);
      c.fillStyle = '#fff';
      c.textBaseline = 'middle';
      c.font = '24px Bungee';
      c.fillText(o ? 'ORDER' : 'NO ORDER', 14, 28);
      c.fillStyle = '#1b2328';
      if (!o) {
        c.font = '28px VT323';
        wrap(c, 'Enjoy the silence while it lasts.', w - 30).forEach((l, i) => c.fillText(l, 15, 90 + i * 28));
        return;
      }
      c.font = '600 28px "Barlow Condensed"';
      c.fillText(o.name, 14, 70, w - 28);
      let y = 104;
      if (o.order.products.length) {
        c.font = '600 31px "Barlow Condensed"';
        c.fillText(`Scan ${o.order.products.length} item${o.order.products.length > 1 ? 's' : ''}`, 14, y);
        y += 36;
      }
      for (const id of o.order.food) {
        const r = RECIPES[id];
        c.font = '27px Bungee';
        c.fillStyle = '#c3202b';
        c.fillText(r.name.toUpperCase(), 14, y, w - 28);
        c.fillStyle = '#1b2328';
        c.font = '600 29px "Barlow Condensed"';
        const bits = r.fill ? [`cup of ${r.fill}`] : r.id === 'fries' ? ['potato, in the fryer'] : [`${r.base === 'bun' ? 'bun' : 'long bun'}, ${r.needs.map((n) => (n === 'patty' || n === 'sausage' ? `cooked ${n}` : n)).join(', ')}${r.sauce ? `, ${r.sauce}` : ''}`];
        for (const b of wrap(c, bits[0], w - 34)) {
          y += 29;
          c.fillText(b, 16, y);
        }
        y += 36;
      }
      const k = clamp(o.patience, 0, 1);
      c.fillStyle = '#d8d0b8';
      c.fillRect(14, h - 34, w - 28, 18);
      c.fillStyle = k > 0.5 ? '#3fae5a' : k > 0.25 ? '#e9b414' : '#c3202b';
      c.fillRect(14, h - 34, (w - 28) * k, 18);
    });
  }

  toggleLock(v = !g.store.door.locked) {
    if (g.store.door.broken) {
      g.sfx.beep(this.regAt, false);
      return;
    }
    g.store.door.setLocked(v);
    (this.lockLamp.material as THREE.MeshBasicMaterial).color.setHex(v ? 0xff2a2a : 0x35d063);
    g.sfx.metal({ x: 0, y: 1.2, z: -5 }, 0.7);
  }

  // ---- Machines ----
  /** The lever has been pulled: whatever is out goes away, whatever was away comes out. */
  private swap() {
    this.door.swing(false);
    this.pour = null;
    this.lift.swap();
    g.sfx.whoosh({ x: 0.78, y: 1.3, z: 3.4 }, 1);
    g.sfx.spray({ x: 0.78, y: 1.3, z: 3.4 });
  }
  /** What the hood says is up there, or down there. */
  private ride() {
    const y = this.lift.y;
    this.door.lift(TOP + 0.2 + y);
    this.taps.forEach((b) => {
      b.pos.y = TOP + RISE + 0.42 + y;
      b.enabled = this.lift.ready(1);
    });
    this.go.pos.y = TOP + 0.12 + y;
    this.go.enabled = this.lift.ready(0);
    const t = this.lift.which ? 'MICROWAVE' : 'DRINKS';
    if (t === this.parkedText) return;
    this.parkedText = t;
    this.parked.draw((c, w, h) => {
      c.fillStyle = '#23272b';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f3c51b';
      c.font = '38px Bungee';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(t, w / 2, 36);
      c.fillStyle = '#f4efe2';
      c.font = '600 28px "Barlow Condensed"';
      c.fillText('pull the lever', w / 2, 74);
    });
  }
  private dispense(fill: Fill, x: number, z: number) {
    this.pour = { fill, t: 1.9, x, z };
  }
  private startMicro() {
    if (this.micro.on) return;
    this.micro = { on: true, t: 3.6, shut: false };
    // It is keen: it shuts its own door.
    this.door.swing(false);
    g.sfx.clack({ x: 0.72, y: 1.1, z: 3.25 }, 5, true);
  }

  /** Trigger held on a tool. */
  useTool(it: Item, first: boolean, aim: { o: THREE.Vector3; d: THREE.Vector3 }, dt: number) {
    const id = it.def.id;
    if (id === 'ketchup' || id === 'mustard') {
      g.sfx.squirt(aim.o);
      const color = id === 'ketchup' ? 0xc9201c : 0xe9b414;
      g.fx.emit('drop', aim.o, 2, color, 0.5, aim.d);
      const hit = g.physics.cast(aim.o, aim.d, 2.4, 0xffffffff, it.ent?.body);
      if (!hit) return;
      _a.copy(aim.o).addScaledVector(aim.d, hit.t);
      const e = hit.ent;
      if (e?.type === 'item') {
        let on: Item = e.ref;
        on.sauces.add(id);
        // Sauce lands on the top of the stack.
        if (on.stack.length) on = on.stack[on.stack.length - 1];
        g.items.blob(_a, color, 0.011, on, null);
      } else if (e?.type === 'char') {
        g.items.blob(_a, color, 0.016, null, e.ref.rig.bones[e.part].matrixWorld);
        e.ref.sauced(id);
      } else g.fx.splat(_a, { x: -aim.d.x, y: -aim.d.y + 0.2, z: -aim.d.z }, color, 0.02);
    } else if (id === 'extinguisher') {
      g.sfx.spray(aim.o);
      g.fx.emit('smoke', aim.o, 3, 0xeef4f6, 1.2, _a.copy(aim.d).multiplyScalar(3));
      const hit = g.physics.cast(aim.o, aim.d, 3.6, 0xffffffff, it.ent?.body);
      if (hit?.ent && hit.ent.type !== 'static' && hit.ent.type !== 'panel') {
        const k = (1 - hit.t / 4) * dt;
        if (hit.ent.type === 'char') hit.ent.ref.shove(aim.d, k * 26);
        else {
          if (hit.ent.type === 'item') hit.ent.ref.wake();
          hit.ent.body.applyImpulse({ x: aim.d.x * k * 9, y: k * 2, z: aim.d.z * k * 9 }, true);
        }
      }
    } else if (id === 'torch') this.clues.shine(aim.o, aim.d);
    else if (id === 'gun' && first) {
      const hit = g.physics.cast(aim.o, aim.d, 9, 0xffffffff, it.ent?.body);
      const t = hit?.t ?? 9;
      this.beam.position.copy(aim.o);
      this.beam.quaternion.setFromUnitVectors(_a.set(0, 0, -1), aim.d);
      this.beam.scale.z = t;
      this.beamT = 0.12;
      const e = hit?.ent;
      if (e?.type === 'item') this.scan(e.ref);
      else if (e?.type === 'char') {
        const c = e.ref;
        // It has only ever had one setting for things without a barcode. What the number means is up to the clerk.
        const t = `${c.temp.toFixed(1)}\u00b0C`;
        g.sfx.beep(this.regAt);
        g.ui.announce(t, 'no barcode, taking temperature', 2.4, '#f4efe2');
        this.drawScreen(`NO BARCODE. TEMPERATURE ${t}`);
        this.msgT = 2.6;
        c.brain.scanned?.();
      } else g.sfx.beep(aim.o, false);
    }
  }

  update(dt: number) {
    this.lift.update(dt);
    this.ride();
    for (const b of this.buttons) b.update(dt);

    // Scanner glass.
    const over = g.items.inZone(SPOT.scanner);
    for (const it of over)
      if (it.def.price === undefined) continue;
      else if (this.inScan.has(it)) it.scannedAt = g.time;
      else this.scan(it);
    this.inScan = new Set(over);

    // Cash drawer.
    this.drawerOpen += (this.drawerWant - this.drawerOpen) * damp(12, dt);
    this.drawer.position.set(SPOT.register.x, TOP + 0.055, SPOT.register.z - 0.02 + this.drawerOpen * 0.2);
    for (const it of g.items.all) {
      if (it.def.id !== 'cash' || it.carrier) continue;
      const d = Math.hypot(it.pos.x - SPOT.register.x, it.pos.y - (TOP + 0.12), it.pos.z - (SPOT.register.z + 0.12));
      if (d < 0.27 && g.time - it.born > 0.5) {
        g.director.bank(it.value);
        g.sfx.cash(this.regAt);
        g.player.dropItem(it);
        g.items.remove(it);
        this.drawerWant = 0;
        break;
      }
    }

    // Grill. Iron takes a moment to heat up and longer to cool down.
    this.grillHeat = clamp(this.grillHeat + dt * (this.grill.on ? 0.6 : -0.3), 0, 1);
    this.oilHeat = clamp(this.oilHeat + dt * (this.fryer.on ? 0.5 : -0.25), 0, 1);
    const searing = this.grillHeat > 0.35;
    let hot = 0;
    for (const it of g.items.inZone(SPOT.grill)) {
      if (!searing || (it.held && it.pos.y > TOP + 0.12)) continue;
      hot++;
      if (it.def.cooks || it.def.volatile || it.stack.length) g.items.warm(it, dt * 0.13 * this.grillHeat);
      if (Math.random() < dt * 3) g.fx.emit('smoke', it.pos, 1, it.cook > 1.5 ? 0x222222 : 0xcccccc, 0.15);
      // Fat spits.
      if (Math.random() < dt * 5) g.fx.emit('drop', it.pos, 2, 0xffd27a, 1.1, { x: 0, y: 1, z: 0 });
    }
    this.heatNow += (Math.min(1, hot * 0.5) - this.heatNow) * damp(2, dt);
    g.sfx.loop('grill', { x: -0.72, y: 1, z: 3.45 }, 'sizzle', hot ? 0.05 + Math.min(4, hot) * 0.03 : 0);

    // Fryer.
    let dip = 0;
    for (const it of g.items.inZone(SPOT.fryer)) {
      if (this.oilHeat < 0.35) break;
      dip++;
      it.heat += dt * 0.35 * this.oilHeat;
      if (it.def.volatile && it.heat > 0.85) g.items.explode(it);
      else if (it.heat > 0.7 && !it.fried) {
        it.heat = 0;
        g.items.fry(it);
        g.sfx.bell({ x: 0.17, y: 1, z: 3.45 });
      }
      if (Math.random() < dt * 14) g.fx.emit('drop', it.pos, 2, 0xf0b83a, 0.8);
      if (Math.random() < dt * 5) g.fx.emit('smoke', { x: it.pos.x, y: TOP + 0.08, z: it.pos.z }, 1, 0xe8e4d8, 0.25, { x: 0, y: 1, z: 0 });
    }
    this.oilT += dt * (dip ? 11 : 1.6) * this.oilHeat;
    this.oilTex.offset.x = (Math.floor(this.oilT) % 3) / 3;
    this.heat.material.color.setScalar(0.03 + this.grillHeat ** 2 * (0.5 + this.heatNow * 0.95 + Math.sin(g.time * 7) * 0.05 * (0.3 + this.heatNow)));
    [this.grill, this.fryer].forEach((d, i) => this.lamps.setColorAt(i, _c.setHex(d.on ? 0xff5a1a : 0x2a1208)));
    this.lamps.instanceColor!.needsUpdate = true;
    g.sfx.loop('fryer', { x: 0.17, y: 1, z: 3.45 }, 'sizzle', dip ? 0.2 : 0);

    // Faces on the grill count too.
    this.hotT -= dt;
    if (this.hotT <= 0) {
      this.hotT = 0.45;
      for (const c of g.cast.active)
        for (const part of [0, 1, 3, 5]) {
          const p = c.rig.pos[part];
          if ((searing && inBox(p, SPOT.grill, 0.08)) || (this.oilHeat > 0.35 && inBox(p, SPOT.fryer, 0.08))) {
            c.hit(part, 7, { x: 0, y: 0.6, z: -1 }, 1, 'heat');
            g.fx.emit('smoke', p, 6, 0x333333, 0.6);
            g.sfx.splat(p);
          }
        }
    }

    // Microwave.
    const down = this.lift.y;
    const mz = { min: { ...SPOT.micro.min, y: SPOT.micro.min.y + down }, max: { ...SPOT.micro.max, y: SPOT.micro.max.y + down } };
    for (const d of this.doors) d.update(dt);
    if (this.micro.on && !this.door.open) this.micro.shut = true;
    if (this.micro.on && this.micro.shut && this.door.open) {
      // Opened half way through, like everybody does.
      this.micro.on = false;
      g.sfx.click({ x: 0.72, y: 1.1, z: 3.25 });
    }
    if (this.micro.on && this.micro.shut) {
      const before = this.micro.t;
      this.micro.t -= dt;
      const inside = g.items.inZone(mz);
      for (const it of inside) {
        g.items.warm(it, dt * 0.29);
        if (it.gone) {
          // Whatever that was, it is on the walls now.
          this.door.fling();
          this.micro.on = false;
          break;
        }
        if (it.def.metal && !it.def.volatile && Math.random() < dt * 9) {
          g.fx.emit('spark', it.pos, 6, 0x9fe8ff, 3);
          g.sfx.buzz(it.pos);
        }
      }
      if (this.micro.on && this.micro.t <= 0) {
        this.micro.on = false;
        g.sfx.bell({ x: 0.72, y: 1.2, z: 3.35 });
        if (inside.some((i) => i.def.metal && !i.gone)) this.door.fling(), g.fx.blast({ x: 0.72, y: TOP + 0.2, z: 3.35 }, 1.3, 3);
      } else if (Math.floor(before * 4) !== Math.floor(this.micro.t * 4)) this.microDoor.material.opacity = rand(0.45, 0.62);
    }
    this.microDoor.material.color.setHex(this.micro.on ? 0xffd27a : 0x1a2422);
    // Never been set. Nobody knows how.
    const t = this.micro.on ? `0:0${Math.ceil(this.micro.t)}` : g.store.creep ? '1:00' : g.time % 2 < 1 ? '12:00' : '';
    if (t !== this.clockText) {
      this.clockText = t;
      this.clock.draw((c, w, h) => {
        c.fillStyle = '#061410';
        c.fillRect(0, 0, w, h);
        c.fillStyle = g.store.creep && !this.micro.on ? '#ff3a3a' : '#5dffb0';
        c.font = '34px VT323';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(t, w / 2, h / 2 + 2);
      });
    }
    g.sfx.loop('micro', { x: 0.72, y: 1.1, z: 3.35 }, 'microwave', this.micro.on ? 0.16 : 0);

    // A cup let go of near a tap settles upright under it: they are far too light to stand up by hand.
    for (const it of g.items.all) {
      if (it.def.id !== 'cup' || it.held || it.carrier || it.parent || !it.ent || !this.lift.ready(1) || Math.abs(it.pos.z - TAP_Z) > 0.13 || Math.abs(it.pos.y - TOP - 0.1) > 0.12) continue;
      const x = TAP_X.find((k) => Math.abs(it.pos.x - k) < 0.11);
      const b = it.ent.body;
      const v = b.linvel();
      if (x === undefined || Math.hypot(v.x, v.y, v.z) > 1.6 || g.items.all.some((o) => o !== it && o.def.id === 'cup' && !o.held && Math.hypot(o.pos.x - x, o.pos.z - TAP_Z) < 0.05)) continue;
      const off = Math.hypot(it.pos.x - x, it.pos.z - TAP_Z);
      const r = b.rotation();
      if (off < 0.012 && 1 - 2 * (r.x * r.x + r.z * r.z) > 0.99) continue;
      b.setTranslation({ x, y: TOP + 0.087, z: TAP_Z }, true);
      b.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Drinks.
    if (this.pour) {
      const { fill, x, z } = this.pour;
      this.pour.t -= dt;
      const y = TOP + 0.3;
      const cup = g.items.nearest({ x, y: TOP + 0.1, z }, 0.13, (i) => i.def.id === 'cup');
      g.fx.emit('drop', { x, y, z }, 2, FILL_COLOR[fill], 0.1, { x: 0, y: -8, z: 0 });
      g.sfx.squirt({ x, y, z });
      if (cup) {
        if (cup.fill && cup.fill !== fill && cup.level > 0.1) cup.fill = 'coffee';
        else cup.fill = fill;
        cup.level = Math.min(1, cup.level + dt * 0.62);
        cup.dirty = true;
      } else if (Math.random() < dt * 9) g.fx.splat({ x: x + rand(-0.05, 0.05), y: TOP + 0.02, z: z + rand(-0.05, 0.05) }, { x: 0, y: 1, z: 0 }, FILL_COLOR[fill], 0.03);
      if (this.pour.t <= 0) this.pour = null;
    }

    if (this.msgT > 0 && (this.msgT -= dt) <= 0) this.drawScreen();
    this.beamT -= dt;
    this.beam.visible = this.beamT > 0;
    this.cameras.update(dt);
    this.clues.update(dt);
    const st = g.director?.stalker;
    // Only for the cameras nobody is looking through.
    const warn = !!st?.at && st.stage >= 2 && this.cameras.view !== st.at && g.time % 0.7 < 0.35;
    this.alarm.material.color.setHex(warn ? 0xff2a1a : 0x2a0808);
  }

  reset() {
    this.scans = [];
    this.setOrder(null);
    this.drawScreen();
    this.drawerWant = 0;
    this.pour = null;
    this.micro.on = false;
    this.lift.reset();
    this.cameras.reset();
    this.clues.wipe();
    this.doors.forEach((d) => d.reset());
    this.ride();
    this.grill.on = this.fryer.on = true;
    this.grillHeat = this.oilHeat = 1;
    (this.lockLamp.material as THREE.MeshBasicMaterial).color.setHex(0x35d063);
  }
}
const _a = new THREE.Vector3();
const _c = new THREE.Color();
