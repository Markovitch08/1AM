import * as THREE from 'three';
import { lit } from '../world/light';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import url from '../assets/hands.glb?url';
import { at, ball, cyl, merge } from '../core/build';
import { matProp } from '../core/textures';
import { clamp, damp } from '../core/util';

// "Free Pack - VR Hands (Rigged)" by PolyOne Studio, CC BY 4.0. See README for changes.
let source: THREE.Object3D;
export async function loadHands() {
  source = (await new GLTFLoader().loadAsync(url)).scene;
  source.updateMatrixWorld(true);
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
const SPLAY = [0.09, 0.01, -0.08, -0.17];
/** Bend at each knuckle in radians, hand relaxed and hand shut. */
const OPEN = [0.16, 0.24, 0.14];
const SHUT = [1.42, 1.72, 0.95];
/** Thumb bone directions for the left hand: +X out of the palm, +Y thumb side, -Z fingertips. */
const THUMB_OPEN = [[0.45, 0.6, -0.65], [0.22, 0.62, -0.75], [0.1, 0.5, -0.86]].map((v) => new THREE.Vector3(...v).normalize());
const THUMB_SHUT = [[0.8, 0.12, -0.6], [0.38, -0.3, -0.86], [-0.05, -0.93, -0.36]].map((v) => new THREE.Vector3(...v).normalize());

interface Joint {
  bone: THREE.Bone;
  /** Orientation with the finger pointing straight ahead (fingers) or as authored (thumb), in hand space. */
  rest: THREE.Quaternion;
  dir: THREE.Vector3;
}
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _s = new THREE.Quaternion();
const _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const BACK = new THREE.Vector3(0, 0, 1);
const WRIST = new THREE.Vector3(0, 0.014, 0.072);
const MAX_BEND = 0.75;

/** One posable hand. Local space: palm at the origin, fingertips -Z, thumb +Y. */
export class HandModel {
  readonly root = new THREE.Group();
  private sleeve = new THREE.Group();
  private fingers: Joint[][] = [];
  private thumb: Joint[] = [];
  /** Hand bone orientation, which every first knuckle hangs off. */
  private base = new THREE.Quaternion();
  private curl = [0, 0, 0, 0, 0];
  private out: 1 | -1;

  constructor(side: 0 | 1) {
    this.out = side ? -1 : 1;
    const body = clone(source);
    const S = side ? 'J_Right_Hand' : 'J_Left_Hand';
    const bones: THREE.Bone[] = [];
    let skin!: THREE.SkinnedMesh;
    body.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone);
      if (o instanceof THREE.SkinnedMesh) skin = o;
    });
    const find = (n: string) => bones.find((b) => b.name.startsWith(n))!;
    body.updateMatrixWorld(true);

    // Both hands share one mesh in the file: keep this one's triangles only.
    const whole = skin.geometry;
    const px = whole.getAttribute('position');
    const mine: number[] = [];
    const idx = whole.index!;
    for (let i = 0; i < idx.count; i += 3) if (px.getX(idx.getX(i)) > 0 === !side) mine.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    const geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(whole.attributes)) geo.setAttribute(k, a);
    geo.setIndex(mine);
    skin.geometry = geo;
    skin.material = lit(new THREE.MeshLambertMaterial({ map: (skin.material as THREE.MeshStandardMaterial).map, color: 0xcdb8a2 }));
    skin.castShadow = true;
    skin.frustumCulled = false;

    // Line the authored hand up with the game's hand space.
    const pos = (n: string) => find(S + n).getWorldPosition(new THREE.Vector3());
    const wrist = pos('_');
    const knuckle = pos('Middle1');
    const z = wrist.clone().sub(knuckle).normalize();
    const y = pos('Index1').sub(pos('Pinky1'));
    y.addScaledVector(z, -y.dot(z)).normalize();
    const frame = new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(knuckle);
    const toHand = frame.clone().invert();
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    holder.matrix.makeTranslation(0, 0.012, -0.046).multiply(toHand);

    const spin = new THREE.Quaternion().setFromRotationMatrix(toHand);
    const joint = (name: string, straight?: THREE.Vector3): Joint => {
      const bone = find(S + name);
      const a = bone.getWorldPosition(new THREE.Vector3());
      const dir = bone.children[0].getWorldPosition(new THREE.Vector3()).sub(a).applyQuaternion(spin).normalize();
      const rest = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(spin);
      if (straight) rest.premultiply(_q.setFromUnitVectors(dir, straight));
      return { bone, rest, dir };
    };
    this.base.copy(find(`${S}_`).getWorldQuaternion(_q)).premultiply(spin);
    const ahead = new THREE.Vector3(0, 0, -1);
    this.fingers = FINGERS.map((f) => [1, 2, 3].map((k) => joint(`${f}${k}`, ahead)));
    this.thumb = [1, 2, 3].map((k) => joint(`Thumb${k}`));

    // Only now: the joints above were measured in the file's own space.
    holder.add(body);
    this.root.add(holder);
    this.sleeve.add(new THREE.Mesh(merge(at(ball(0.043, 0xef6a3d), 0, 0, 0), at(cyl(0.045, 0.043, 0.045, 0xef6a3d, 14), 0, 0, 0.022, Math.PI / 2), at(cyl(0.048, 0.04, 0.18, 0x2c8f86, 14), 0, 0, 0.125, Math.PI / 2)), matProp));
    this.sleeve.position.copy(WRIST);
    this.root.add(this.sleeve);
    this.pose(0, 0, 0, 1);

    // Cut the arm off inside the cuff, so the stump cannot poke out when the wrist bends.
    this.root.updateMatrixWorld(true);
    skin.skeleton.update();
    const deep = (i: number) => skin.getVertexPosition(i, _v).applyMatrix4(skin.matrixWorld).z > WRIST.z;
    geo.setIndex(mine.filter((_, i) => !mine.slice(i - (i % 3), i - (i % 3) + 3).every(deep)));
  }

  /** Point the sleeve at the elbow (world space), as far as a wrist will bend. Call after `root` has been placed. */
  reach(elbow: THREE.Vector3) {
    _p.copy(this.root.quaternion).invert();
    _v.copy(elbow).sub(this.root.position).applyQuaternion(_p).sub(WRIST).normalize();
    _q.setFromUnitVectors(BACK, _v);
    const bend = 2 * Math.acos(clamp(_q.w, -1, 1));
    this.sleeve.quaternion.identity().slerp(_q, bend > MAX_BEND ? MAX_BEND / bend : 1);
  }

  /** Curl fingers: 0 relaxed, 1 shut. */
  pose(thumb: number, index: number, rest: number, dt: number) {
    const want = [thumb, index, rest, rest, rest];
    const k = damp(28, dt);
    let moved = false;
    for (let i = 0; i < 5; i++) {
      const d = want[i] - this.curl[i];
      if (Math.abs(d) > 0.002) moved = true;
      this.curl[i] += dt >= 1 ? d : d * k;
    }
    if (!moved && dt < 1) return;
    this.fingers.forEach((f, i) => {
      const c = clamp(this.curl[i + 1], 0, 1);
      let bend = 0;
      // Fingers fan out when open and pack together when shut.
      _s.setFromAxisAngle(X, SPLAY[i] * (1 - c));
      _p.copy(this.base);
      f.forEach((j, n) => {
        bend += OPEN[n] + (SHUT[n] - OPEN[n]) * c;
        this.set(j, _q.setFromAxisAngle(Y, -bend * this.out).premultiply(_s).multiply(j.rest));
      });
    });
    _p.copy(this.base);
    this.thumb.forEach((j, n) => {
      _v.copy(THUMB_OPEN[n]).lerp(THUMB_SHUT[n], clamp(this.curl[0], 0, 1)).normalize();
      _v.x *= this.out;
      this.set(j, _q.setFromUnitVectors(j.dir, _v).multiply(j.rest));
    });
  }
  /** Give a bone an orientation in hand space; `_p` carries the parent's down the finger. */
  private set(j: Joint, world: THREE.Quaternion) {
    j.bone.quaternion.copy(_p).invert().multiply(world);
    _p.copy(world);
  }
}
