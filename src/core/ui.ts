import * as THREE from 'three';
import { g } from './ctx';
import { clamp } from './util';

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** A canvas-backed screen or sign in the world. */
export class Panel {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private tex: THREE.CanvasTexture;
  private c: CanvasRenderingContext2D;
  constructor(w: number, h: number, private pw: number, private ph: number, transparent = false) {
    const cv = document.createElement('canvas');
    cv.width = pw;
    cv.height = ph;
    this.c = cv.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent, toneMapped: false }));
  }
  draw(fn: Draw) {
    this.c.clearRect(0, 0, this.pw, this.ph);
    this.c.save();
    fn(this.c, this.pw, this.ph);
    this.c.restore();
    this.tex.needsUpdate = true;
  }
}

export function wrap(c: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const t = line ? `${line} ${w}` : w;
      if (c.measureText(t).width > max && line) {
        out.push(line);
        line = w;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

interface Bubble {
  panel: Panel;
  who: object | null;
  until: number;
  born: number;
}
const BW = 512;
const BH = 224;

/** Speech bubbles and big floating captions. */
export class Ui {
  private bubbles: Bubble[] = [];
  private banner = new Panel(1.5, 0.42, 768, 215, true);
  private bannerUntil = 0;
  private bannerBorn = 0;

  constructor() {
    for (let i = 0; i < 6; i++) {
      const panel = new Panel(0.98, 0.43, BW, BH, true);
      panel.mesh.visible = false;
      panel.mesh.renderOrder = 20;
      panel.mesh.material.depthWrite = false;
      g.scene.add(panel.mesh);
      this.bubbles.push({ panel, who: null, until: 0, born: 0 });
    }
    this.banner.mesh.visible = false;
    this.banner.mesh.renderOrder = 30;
    this.banner.mesh.material.depthTest = false;
    g.scene.add(this.banner.mesh);
  }

  say(who: object, text: string, secs: number, mood: 'calm' | 'angry' | 'wrong', name = '') {
    const b = this.bubbles.find((x) => x.who === who) ?? this.bubbles.find((x) => !x.who) ?? this.bubbles.reduce((a, x) => (x.until < a.until ? x : a));
    b.who = who;
    b.born = g.time;
    b.until = g.time + secs;
    const [bg, fg] = mood === 'angry' ? ['#ffde59', '#7a1206'] : mood === 'wrong' ? ['#12161a', '#8dffb0'] : ['#fffdf4', '#1b2328'];
    b.panel.draw((c) => {
      let size = 40;
      let lines: string[] = [];
      for (; size > 20; size -= 3) {
        c.font = `600 ${size}px "Barlow Condensed"`;
        lines = wrap(c, text, BW - 56);
        if (lines.length * size * 1.02 < BH - 72) break;
      }
      const lh = size * 1.02;
      const h = lines.length * lh + 34;
      const top = BH - 26 - h;
      c.fillStyle = bg;
      c.beginPath();
      if (mood === 'angry') {
        // Jagged edge for shouting.
        const pts = 26;
        for (let i = 0; i <= pts; i++) c.lineTo(8 + ((BW - 16) * i) / pts, top + (i % 2 ? 9 : 0));
        for (let i = pts; i >= 0; i--) c.lineTo(8 + ((BW - 16) * i) / pts, top + h - (i % 2 ? 9 : 0));
      } else c.roundRect(8, top, BW - 16, h, 18);
      c.fill();
      c.beginPath();
      c.moveTo(BW / 2 - 18, top + h - 6);
      c.lineTo(BW / 2 + 18, top + h - 6);
      c.lineTo(BW / 2 - 4, BH - 2);
      c.fill();
      if (name) {
        c.font = '22px Bungee';
        const w = c.measureText(name).width + 22;
        c.fillStyle = fg;
        c.fillRect(24, top - 19, w, 28);
        c.fillStyle = bg;
        c.textBaseline = 'middle';
        c.fillText(name, 35, top - 4);
      }
      c.fillStyle = fg;
      c.font = `600 ${size}px "Barlow Condensed"`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      lines.forEach((l, i) => c.fillText(l, BW / 2, top + 19 + lh * (i + 0.5)));
    });
  }
  hush(who: object) {
    for (const b of this.bubbles) if (b.who === who) b.until = 0;
  }

  /** Large caption that floats in front of the player for a few seconds. */
  announce(title: string, sub = '', secs = 3.5, color = '#ffe14f') {
    this.bannerBorn = g.time;
    this.bannerUntil = g.time + secs;
    this.banner.draw((c, w, h) => {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      let size = 84;
      do c.font = `${size}px Bungee`;
      while (c.measureText(title).width > w - 40 && (size -= 4) > 20);
      c.lineWidth = 16;
      c.strokeStyle = '#10151a';
      c.strokeText(title, w / 2, sub ? 76 : h / 2);
      c.fillStyle = color;
      c.fillText(title, w / 2, sub ? 76 : h / 2);
      if (sub) {
        c.font = '600 42px "Barlow Condensed"';
        c.lineWidth = 11;
        const lines = wrap(c, sub, w - 40).slice(0, 2);
        lines.forEach((l, i) => {
          c.strokeText(l, w / 2, 146 + i * 42);
          c.fillStyle = '#fff';
          c.fillText(l, w / 2, 146 + i * 42);
        });
      }
    });
  }

  private v = new THREE.Vector3();
  private f = new THREE.Vector3();
  update(headOf: (who: object, out: THREE.Vector3) => boolean) {
    const cam = g.player.head;
    for (const b of this.bubbles) {
      const m = b.panel.mesh;
      if (!b.who || g.time > b.until || !headOf(b.who, this.v)) {
        b.who = null;
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.copy(this.v);
      m.position.y += 0.44;
      // Keep text readable at the far end of the store.
      const d = this.v.distanceTo(cam);
      const k = clamp(d / 2.2, 0.8, 2.1) * clamp((g.time - b.born) * 9, 0.1, 1);
      m.scale.setScalar(k);
      m.position.y += (k - 1) * 0.16;
      m.rotation.y = Math.atan2(cam.x - m.position.x, cam.z - m.position.z);
    }
    const bm = this.banner.mesh;
    bm.visible = g.time < this.bannerUntil && !g.director.board.open;
    if (bm.visible) {
      this.f.copy(g.player.forward).setY(0).normalize();
      this.v.copy(cam).addScaledVector(this.f, 1.7);
      this.v.y = cam.y + 0.62;
      if (g.time - this.bannerBorn < g.dt * 2) bm.position.copy(this.v);
      else bm.position.lerp(this.v, 0.06);
      bm.rotation.y = Math.atan2(cam.x - bm.position.x, cam.z - bm.position.z);
      const t = g.time - this.bannerBorn;
      bm.scale.setScalar(clamp(t * 6, 0, 1) * clamp((this.bannerUntil - g.time) * 5, 0, 1));
    }
  }
}
