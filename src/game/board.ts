import * as THREE from 'three';
import { box } from '../core/build';
import { g } from '../core/ctx';
import { matProp } from '../core/textures';
import { Panel } from '../core/ui';
import type { Hand } from '../player/hand';

export interface Choice {
  label: string;
  sub?: string;
  color?: string;
  wide?: boolean;
  off?: boolean;
  act: () => void;
}
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

class Key {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  private face = new Panel(0.34, 0.115, 384, 130);
  private cap: THREE.Mesh;
  private wide = false;
  choice: Choice | null = null;
  private pop = 0;
  private inside = new Set<Hand>();
  hot = false;
  constructor(parent: THREE.Object3D) {
    this.cap = new THREE.Mesh(box(0.36, 0.135, 0.05, 0x23272b, 0.012), matProp);
    this.face.mesh.position.z = 0.0262;
    this.cap.add(this.face.mesh);
    this.group.add(this.cap);
    parent.add(this.group);
  }
  get hint() {
    return this.choice?.off ? 'locked' : (this.choice?.label.toLowerCase() ?? '');
  }
  set(c: Choice | null, x = 0, y = 0) {
    this.choice = c;
    this.group.visible = !!c;
    this.inside.clear();
    if (!c) return;
    this.wide = !!c.wide;
    this.group.position.set(x, y, 0);
    this.group.scale.set(this.wide ? 2.06 : 1, 1, 1);
    this.face.draw((k, w, h) => {
      const bg = c.off ? '#4b575d' : (c.color ?? '#2c8f86');
      k.fillStyle = bg;
      k.fillRect(0, 0, w, h);
      k.fillStyle = 'rgba(0,0,0,.22)';
      k.fillRect(0, h - 12, w, 12);
      // Undo the stretch on double-width keys so the lettering keeps its shape.
      k.translate(w / 2, 0);
      if (this.wide) k.scale(1 / 2.06, 1);
      const room = (this.wide ? w * 2.06 : w) - 30;
      k.textAlign = 'center';
      k.textBaseline = 'middle';
      k.fillStyle = c.off ? '#a9b3b7' : bg === '#f3c51b' ? '#1b2328' : '#fff';
      let s = 42;
      do k.font = `${s}px Bungee`;
      while (k.measureText(c.label).width > room && (s -= 2) > 12);
      k.fillText(c.label, 0, c.sub ? 46 : h / 2 - 3);
      if (c.sub) {
        k.font = '600 30px "Barlow Condensed"';
        k.fillText(c.sub, 0, 90, room);
      }
    });
  }
  press() {
    if (!this.choice || this.pop > 0.3) return;
    this.pop = 1;
    if (this.choice.off) {
      g.sfx.beep(this.pos, false);
      return;
    }
    g.sfx.punch(this.pos, 0.5);
    g.sfx.click(this.pos);
    this.choice.act();
  }
  touch(h: Hand, inv: THREE.Matrix4, age: number) {
    if (!this.choice) return;
    const p = _v.copy(h.pos).applyMatrix4(inv).sub(this.group.position);
    const near = Math.abs(p.x) < (this.wide ? 0.38 : 0.19) + 0.02 && Math.abs(p.y) < 0.09 && Math.abs(p.z) < 0.085;
    if (near && !this.inside.has(h)) {
      this.inside.add(h);
      // Ignore hands already resting where the board appeared.
      if (age > 0.4) {
        h.pulse(0.8, 60);
        this.press();
      }
    } else if (!near) this.inside.delete(h);
  }
  update(dt: number) {
    this.pop = Math.max(0, this.pop - dt * 4);
    this.cap.position.z = -this.pop * 0.03 + (this.hot ? 0.012 : 0);
    this.group.getWorldPosition(this.pos);
    this.hot = false;
  }
}

/** A sign with punchable buttons: the title screen, pause menu, results and sandbox controls are all one of these. */
export class Board {
  readonly root = new THREE.Group();
  private keys: Key[] = [];
  private sign = new Panel(0.98, 0.62, 784, 496);
  /** Seconds on show. Its own clock, because the game's stops while paused. */
  private age = 0;
  open = false;
  constructor() {
    this.root.visible = false;
    this.root.add(this.sign.mesh);
    const frame = new THREE.Mesh(box(1.02, 0.66, 0.03, 0x23272b, 0.01), matProp);
    frame.position.z = -0.018;
    this.sign.mesh.add(frame);
    for (let i = 0; i < 16; i++) this.keys.push(new Key(this.root));
    g.scene.add(this.root);
  }

  show(draw: Draw, choices: Choice[], at: THREE.Vector3, yaw: number, cols = 2) {
    this.open = true;
    this.age = 0;
    this.root.visible = true;
    this.root.position.copy(at);
    this.root.rotation.set(0, yaw, 0);
    this.sign.draw(draw);
    this.sign.mesh.position.set(0, 0.52, -0.1);
    this.sign.mesh.rotation.x = 0;
    let row = 0;
    let c = 0;
    const W = 0.385;
    this.keys.forEach((k, i) => {
      const ch = choices[i];
      if (!ch) return k.set(null);
      if (ch.wide && c) {
        c = 0;
        row++;
      }
      const x = ch.wide ? 0 : (c - (cols - 1) / 2) * W;
      k.set(ch, x, 0.09 - row * 0.158);
      if (ch.wide || ++c >= cols) {
        c = 0;
        row++;
      }
    });
    this.root.updateMatrixWorld(true);
  }
  hide() {
    this.open = false;
    this.root.visible = false;
  }
  private inv = new THREE.Matrix4();
  touch(h: Hand) {
    if (!this.open) return;
    this.inv.copy(this.root.matrixWorld).invert();
    for (const k of [...this.keys]) if (this.open) k.touch(h, this.inv, this.age);
  }
  private ray = new THREE.Raycaster();
  pick(o: THREE.Vector3, d: THREE.Vector3): Key | null {
    if (!this.open) return null;
    this.ray.set(o, d);
    this.ray.far = 3;
    for (const k of this.keys) {
      if (!k.choice) continue;
      if (this.ray.intersectObject(k.group, true).length) {
        k.hot = true;
        return k;
      }
    }
    return null;
  }
  update(dt: number) {
    this.age += dt;
    if (this.open) for (const k of this.keys) k.update(dt);
  }
}
const _v = new THREE.Vector3();
