import * as THREE from 'three';
import { g } from '../core/ctx';
import { clamp } from '../core/util';
import type { Item } from './items';

interface Print {
  /** What it was left on, or null for the counter itself. */
  on: Item | null;
  at: THREE.Vector3;
  wrong: boolean;
  who: object;
}
const MAX = 8;
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

/** Handprints that only the purple torch brings up. People leave five fingers. */
export class Clues {
  prints: Print[] = [];
  private marks: THREE.InstancedMesh[] = [];
  private beam: THREE.Mesh;
  private lit = 0;
  private o = new THREE.Vector3();
  private d = new THREE.Vector3(0, 0, -1);

  constructor() {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 128;
    const c = cv.getContext('2d')!;
    c.strokeStyle = c.fillStyle = '#fff';
    c.lineCap = 'round';
    const hand = (x: number, fingers: number, len: number, wide: number, palm: number) => {
      c.beginPath();
      c.ellipse(x, 86, palm, palm * 1.1, 0, 0, 7);
      c.fill();
      c.lineWidth = wide;
      for (let i = 0; i < fingers; i++) {
        const a = -Math.PI / 2 + (i / (fingers - 1) - 0.5) * 1.9;
        const l = len * (1 - Math.abs(i / (fingers - 1) - 0.45) * 0.55);
        c.beginPath();
        c.moveTo(x + Math.cos(a) * palm * 0.9, 86 + Math.sin(a) * palm * 0.9);
        c.lineTo(x + Math.cos(a) * (palm + l), 86 + Math.sin(a) * (palm + l));
        c.stroke();
      }
    };
    hand(64, 5, 30, 12, 22);
    hand(192, 8, 58, 5, 15);
    const tex = new THREE.CanvasTexture(cv);
    [0, 0.5].forEach((u) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setX(i, u + uv.getX(i) / 2);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false }), MAX);
      m.setColorAt(0, _c);
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 5;
      g.scene.add(m);
      this.marks.push(m);
    });
    this.beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.9, 18, 1, true).translate(0, -0.45, 0).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x5a28ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false }),
    );
    this.beam.visible = false;
    g.scene.add(this.beam);
  }

  /** Somebody touched this. */
  leave(who: object, on: Item | null, at: THREE.Vector3, wrong: boolean) {
    if (this.prints.length >= MAX) this.prints.shift();
    this.prints.push({ on, at: at.clone(), wrong, who });
  }
  /** They have gone, and somebody has wiped the counter. Nobody knows who. */
  wipe(who?: object) {
    this.prints = who ? this.prints.filter((p) => p.who !== who) : [];
  }

  /** The torch is on, this frame. */
  shine(o: THREE.Vector3, d: THREE.Vector3) {
    this.lit = 0.05;
    this.o.copy(o);
    this.d.copy(d);
  }
  /** How brightly the torch is showing a point up, 0 to 1. */
  glow(p: THREE.Vector3) {
    if (this.lit <= 0) return 0;
    _p.copy(p).sub(this.o);
    const t = _p.dot(this.d);
    if (t < 0 || t > 1.6) return 0;
    const off = _p.addScaledVector(this.d, -t).length();
    return clamp(1.35 - off / (0.06 + t * 0.24), 0, 1);
  }

  update(dt: number) {
    this.lit -= dt;
    const on = this.lit > 0;
    this.beam.visible = on;
    if (on) {
      this.beam.position.copy(this.o);
      this.beam.quaternion.setFromUnitVectors(_s.set(0, 0, -1), this.d);
    }
    const n = [0, 0];
    if (on)
      for (const p of this.prints) {
        if (p.on?.gone) continue;
        const at = p.on ? p.on.pos : p.at;
        const k = this.glow(at);
        if (k < 0.25) continue;
        const size = p.on ? 0.13 : 0.2;
        if (p.on) {
          // Always round the side that is facing whoever is looking.
          const s = p.on.def.shape;
          const r = s.t === 'ball' ? s.r : s.t === 'cyl' ? s.r : Math.max(s.w, s.d) / 2;
          _p.copy(g.player.head).sub(at).normalize().multiplyScalar(r + 0.015).add(at);
          g.camera.getWorldQuaternion(_q);
        } else {
          _p.copy(at);
          _q.copy(FLAT);
        }
        const w = +p.wrong;
        const m = this.marks[w];
        m.setMatrixAt(n[w], _m.compose(_p, _q, _s.setScalar(size * (p.wrong ? 1.35 : 1))));
        m.setColorAt(n[w], _c.setHex(p.wrong ? 0x7dff1e : 0x6a4dff).multiplyScalar(0.55 + k * 0.45));
        n[w]++;
      }
    this.marks.forEach((m, i) => {
      m.visible = n[i] > 0;
      m.count = n[i];
      if (!m.visible) return;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    });
  }
}
