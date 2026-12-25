import * as THREE from 'three';
import { bodyOf } from '../chars/body';
import { g } from '../core/ctx';
import { at, ball, box, cyl, merge } from '../core/build';
import { Panel } from '../core/ui';
import { rand } from '../core/util';
import { SPOT, TOP } from './layout';

/** What the security cameras see, and what the mirror sees: everything the mirror sees casts a reflection. */
export const FILMED = 3;
export const REFLECTED = 4;

export const VIEWS = ['SHOP FLOOR', 'CAR PARK', 'STOCKROOM'];
/** The stockroom is a set in the middle of nowhere. Only its camera can see it. */
const SET = 40;
/** Where the thing on the cameras stands, furthest first. */
const MARKS: Record<1 | 2, [number, number][]> = {
  1: [[-3.4, -13.5], [-2, -11], [-0.9, -8.9], [0.5, -7.3]],
  2: [[SET - 1.1, -2.6], [SET + 0.7, -1.4], [SET - 0.5, -0.2], [SET + 0.5, 0.9]],
};
const _v = new THREE.Vector3();

/** The security monitor, the mirror behind the counter, and the thing that only shows up on one of them. */
export class Cameras {
  /** Index into `VIEWS`. */
  view = 0;
  /** The monitor's glass. */
  readonly screen: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly mirror: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private feed = new THREE.WebGLRenderTarget(200, 150);
  private glass = new THREE.WebGLRenderTarget(160, 160);
  private label = new Panel(0.35, 0.265, 200, 150, true);
  private cams: THREE.PerspectiveCamera[];
  private eye: THREE.PerspectiveCamera;
  private figure = new THREE.Group();
  private frame = 0;
  private snow = 0;

  constructor(monitor: THREE.Object3D) {
    for (const t of [this.feed, this.glass]) {
      t.texture.colorSpace = THREE.SRGBColorSpace;
      t.texture.magFilter = THREE.NearestFilter;
    }
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.265), new THREE.MeshBasicMaterial({ map: this.feed.texture, color: 0xbfffd0, toneMapped: false }));
    this.screen.position.set(0, 0.01, 0.0115);
    this.label.mesh.position.set(0, 0.01, 0.0135);
    monitor.add(this.screen, this.label.mesh);

    const cam = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov: number, layer: number, aspect = 4 / 3) => {
      const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 30);
      c.position.set(x, y, z);
      c.lookAt(tx, ty, tz);
      c.layers.set(layer);
      return c;
    };
    this.cams = [cam(2.4, 2.7, -4.2, 0, 1, 0.8, 58, FILMED), cam(1.7, 2.9, -5.4, -0.4, 0.8, -8.6, 70, FILMED), cam(SET + 1.6, 2.5, 2.3, SET - 0.4, 0.9, -1.2, 66, FILMED)];

    // A round shop mirror on the wall behind the clerk, tipped down at whoever is at the counter.
    const M = SPOT.mirror;
    this.eye = cam(M.x, M.y, M.z - 0.1, 0, 0.95, 0.2, 74, REFLECTED, 1);
    const dome = new THREE.CircleGeometry(0.27, 28);
    const pos = dome.getAttribute('position');
    const uv = dome.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const [x, y] = [pos.getX(i) / 0.27, pos.getY(i) / 0.27];
      pos.setZ(i, 0.06 * (1 - x * x - y * y));
      // Left and right swap over, as they do.
      uv.setXY(i, 0.5 + x * 0.5, 0.5 + y * 0.5);
      uv.setX(i, 1 - uv.getX(i));
    }
    this.mirror = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ map: this.glass.texture, color: 0xd6dedb, toneMapped: false }));
    this.mirror.position.set(M.x, M.y, M.z);
    this.mirror.lookAt(0, 1.55, 1.9);
    g.scene.add(this.mirror);

    this.stockroom();
    this.lurker();
  }

  private stockroom() {
    const p: THREE.BufferGeometry[] = [at(box(4.4, 0.1, 6, 0x2c2f2c), SET, -0.05, -0.4), at(box(4.4, 3, 0.1, 0x3f463f), SET, 1.5, -3.4), at(box(0.1, 3, 6, 0x353b35), SET - 2.2, 1.5, -0.4), at(box(0.1, 3, 6, 0x353b35), SET + 2.2, 1.5, -0.4), at(box(0.9, 2.1, 0.06, 0x0a0c0a), SET - 1.1, 1.05, -3.33)];
    for (const [x, z] of [[-1.85, -1.6], [-1.85, 0.6], [1.85, -2.2], [1.85, -0.4]])
      for (const y of [0.3, 1, 1.7]) {
        p.push(at(box(0.6, 0.04, 1.5, 0x59625a), SET + x, y, z));
        for (const [dz, s, c] of [[-0.45, 0.4, 0x6f5f41], [0.05, 0.34, 0x5e6a58], [0.5, 0.38, 0x77643f]]) if ((x * 7 + y * 13 + dz * 5) % 3 > -1.4) p.push(at(box(s, s, s, c), SET + x, y + s / 2 + 0.02, z + dz, 0, dz));
      }
    p.push(at(cyl(0.012, 0.012, 0.5, 0x14181a, 6), SET, 2.75, -1.2), at(ball(0.07, 0xffffff), SET, 2.46, -1.2));
    const m = new THREE.Mesh(merge(...p), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    // Never seen through anybody's own eyes.
    m.layers.set(FILMED);
    m.userData.set = true;
    g.scene.add(m);
  }

  private lurker() {
    const geo = bodyOf({ model: 'long' });
    const body = new THREE.Mesh(geo.geo, new THREE.MeshBasicMaterial({ color: 0x070a08, fog: false }));
    const eg = new THREE.SphereGeometry(Math.max(0.035, geo.eye.x * 0.8), 8, 6);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    this.figure.add(body);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(eg, white);
      e.position.set(s * geo.eye.x, geo.eye.y, geo.eye.z);
      this.figure.add(e);
    }
    this.figure.traverse((o) => {
      o.layers.set(FILMED);
      o.userData.set = true;
    });
    this.figure.visible = false;
    g.scene.add(this.figure);
  }

  /** The player is looking right at a picture of camera number `i`, and it is not just snow. */
  watching(i: number) {
    return this.view === i && this.snow <= 0 && this.seen(this.screen, 0.88);
  }
  private seen(o: THREE.Object3D, dot: number) {
    o.getWorldPosition(_v).sub(g.player.head);
    const d = _v.length();
    return d < 3 && _v.dot(g.player.forward) / d > dot;
  }
  next() {
    this.view = (this.view + 1) % VIEWS.length;
    this.snow = 0.22;
    g.sfx.buzz({ x: SPOT.cctv.x, y: TOP + 0.2, z: SPOT.cctv.z });
  }

  update(dt: number) {
    this.snow -= dt;
    const s = g.director?.stalker;
    this.figure.visible = !!s?.at;
    if (s?.at) {
      const [x, z] = MARKS[s.at][s.stage];
      this.figure.position.set(x, 0, z);
      const c = this.cams[s.at].position;
      this.figure.rotation.y = Math.atan2(c.x - x, c.z - z);
    }
    // A few times a second, never both at once, and only when somebody could be looking.
    this.frame++;
    const every = g.lowPower ? 14 : 8;
    const n = this.frame % every;
    if (n === 0 && this.seen(this.screen, 0.35)) this.film(this.feed, this.cams[this.view], true);
    else if (n === every >> 1 && this.seen(this.mirror, 0.35)) this.film(this.glass, this.eye, false);
  }

  private film(to: THREE.WebGLRenderTarget, cam: THREE.PerspectiveCamera, label: boolean) {
    const r = g.renderer;
    const xr = r.xr.enabled;
    const prev = r.getRenderTarget();
    const auto = r.shadowMap.autoUpdate;
    r.xr.enabled = false;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(to);
    r.clear();
    r.render(g.scene, cam);
    r.setRenderTarget(prev);
    r.shadowMap.autoUpdate = auto;
    r.xr.enabled = xr;
    if (!label) return;
    this.screen.material.color.setHex(0xbfffd0).multiplyScalar(rand(1.1, 1.35));
    this.label.draw((c, w, h) => {
      c.fillStyle = 'rgba(0,20,8,.32)';
      for (let y = this.frame % 4; y < h; y += 4) c.fillRect(0, y, w, 1);
      if (this.snow > 0)
        for (let i = 0; i < 260; i++) {
          c.fillStyle = i % 2 ? '#0a140e' : '#cfe8d6';
          c.fillRect(rand(w), rand(h), rand(4, 22), 3);
        }
      c.fillStyle = '#eafff0';
      c.font = '18px VT323';
      c.fillText(`CAM ${this.view + 1} ${VIEWS[this.view]}`, 8, 17);
      if (Math.floor(g.time * 2) % 2) {
        c.fillStyle = '#ff3030';
        c.fillRect(w - 18, 7, 9, 9);
      }
    });
  }

  reset() {
    this.view = 0;
    this.snow = 0;
  }
}
