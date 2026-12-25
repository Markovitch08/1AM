import * as THREE from 'three';
import { g } from '../core/ctx';
import { Panel } from '../core/ui';
import { clamp, inBox, type V3 } from '../core/util';
import type { Item } from '../world/items';
import { SPOT, TOP } from '../world/layout';
import { match, RECIPES, type Recipe, type RecipeId } from './orders';
import { store } from './save';

/** One instruction: what to do, and where. `skill` is what the player has learned once it stops being needed. */
export interface Step {
  text: string;
  at: V3;
  skill: string;
  /** Do this now, whatever else is going on. */
  urgent?: boolean;
}

const mid = (b: { min: V3; max: V3 }, y = 0.06): V3 => ({ x: (b.min.x + b.max.x) / 2, y: TOP + y, z: (b.min.z + b.max.z) / 2 });
const MAT = mid(SPOT.serve);
const GRILL = mid(SPOT.grill);
const FRYER = mid(SPOT.fryer);
const SCANNER = mid(SPOT.scanner);
const DRAWER: V3 = { x: SPOT.register.x, y: TOP + 0.1, z: SPOT.register.z + 0.16 };
const LEDGE: V3 = { x: 0, y: TOP, z: 1.9 };
const NAMES: Record<string, string> = { bun: 'bun', hbun: 'long bun', patty: 'patty', sausage: 'sausage', cheese: 'cheese', lettuce: 'lettuce', tomato: 'tomato', cup: 'cup', potato: 'potato', fries: 'fries' };
const done = (i: Item) => i.cook >= 0.8 && i.cook <= 1.5;
/** Seconds without getting anywhere before it offers a hint: the first time a job comes up, and once it has gone right. */
const STUCK = 14;
const STUCK_AGAIN = 30;
/** How long a hint stays up before it leaves them to it. */
const SHOWN = 6;

const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Always knows the next useful thing to do, and mostly keeps it to itself. */
export class Guide {
  readonly root = new THREE.Group();
  step: Step | null = null;
  private panel = new Panel(0.62, 0.15, 620, 150, true);
  private arrow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private drawn = '';
  private stale = 0;
  private lastKey = '';
  private thinkT = 0;

  constructor() {
    const tri = new THREE.BufferGeometry();
    // A dart pointing down, with a dark rim so it reads against anything.
    const dart = (k: number, c: THREE.Color) => [0, -0.055 * k, 0.045 * k, 0.03 * k, -0.045 * k, 0.03 * k].map((v, i) => [v, i, c] as const);
    const pos: number[] = [];
    const col: number[] = [];
    for (const [k, hex] of [[1.45, 0x10151a], [1, 0xffe14f]] as const) {
      const c = new THREE.Color(hex);
      const d = dart(k, c);
      // Wound to face +Z.
      for (const i of [0, 1, 2]) {
        pos.push(d[i * 2][0], d[i * 2 + 1][0], k === 1 ? 0.001 : 0);
        col.push(c.r, c.g, c.b);
      }
    }
    tri.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tri.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.arrow = new THREE.Mesh(tri, new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, toneMapped: false }));
    this.arrow.renderOrder = 41;
    this.panel.mesh.renderOrder = 42;
    this.panel.mesh.material.depthTest = false;
    this.arrow.frustumCulled = this.panel.mesh.frustumCulled = false;
    this.root.add(this.arrow, this.panel.mesh);
    this.root.visible = false;
    g.scene.add(this.root);
  }

  /** Something went right: they need telling even less. */
  learned(skill: string) {
    const k = g.director.save.known;
    if (k[skill]) return;
    k[skill] = 1;
    store(g.director.save);
  }

  update(dt: number) {
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.15;
      this.step = g.player.settings.guide === 'off' ? null : this.next();
    }
    const s = this.step;
    const key = s ? s.text : '';
    this.stale = key === this.lastKey ? this.stale + dt : 0;
    this.lastKey = key;
    const wait = g.director.save.known[s?.skill ?? ''] ? STUCK_AGAIN : STUCK;
    const stuck = this.stale % (wait + SHOWN) > wait;
    const show = !!s && !g.director.board.open && g.player.down <= 0 && (g.player.settings.guide === 'always' || (s.skill === 'fight' ? !!s.urgent : s.urgent || stuck));
    // What is creeping up on them needs an arrow, not a sentence.
    this.panel.mesh.visible = (s?.skill !== 'fight' || g.player.settings.guide === 'always') && !g.ui.captioned;
    this.root.visible = show;
    if (show) this.place(s);
  }

  /** The space it takes up in the player's view, arrow included, so speech can keep clear of it. */
  box() {
    if (!this.root.visible || !this.panel.mesh.visible) return null;
    this.root.updateMatrixWorld();
    const k = this.root.scale.x;
    const b = g.ui.boxOf(this.panel.mesh.getWorldPosition(_p), this.wide * k, 0.24 * k);
    b.y -= b.h * 0.3;
    return b;
  }
  private wide = 0.6;

  private place(s: Step) {
    const { head, forward } = g.player;
    if (s.text !== this.drawn) {
      this.drawn = s.text;
      this.panel.draw((c, w, h) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        let size = 58;
        do c.font = `${size}px Bungee`;
        while (c.measureText(s.text).width > w - 60 && (size -= 3) > 22);
        const tw = c.measureText(s.text).width + 44;
        this.wide = tw / 1000;
        c.fillStyle = 'rgb(16 21 26 / .88)';
        c.beginPath();
        c.roundRect((w - tw) / 2, h / 2 - size * 0.72, tw, size * 1.44, 16);
        c.fill();
        c.fillStyle = '#ffe14f';
        c.fillText(s.text, w / 2, h / 2 + 3);
      });
    }
    _d.set(s.at.x, s.at.y, s.at.z).sub(head);
    const dist = _d.length();
    _d.divideScalar(dist || 1);
    const off = Math.acos(clamp(_d.dot(forward), -1, 1));
    const cone = 0.5;
    const bob = Math.sin(g.time * 5) * 0.012;
    if (off < cone) {
      const k = clamp(dist / 1.1, 0.7, 2.6);
      this.root.position.set(s.at.x, s.at.y + (0.14 + bob) * k, s.at.z);
      this.root.scale.setScalar(k);
      this.root.quaternion.copy(g.camera.getWorldQuaternion(_q));
      this.arrow.rotation.z = 0;
      this.arrow.position.set(0, 0, 0);
      this.panel.mesh.position.set(0, 0.12, 0);
      return;
    }
    // Out of sight: sit at the edge of view and point the way to turn.
    _p.copy(_d).addScaledVector(forward, -_d.dot(forward));
    if (_p.lengthSq() < 1e-4) _p.set(1, 0, 0);
    _p.normalize();
    g.camera.getWorldQuaternion(_q);
    this.root.position.copy(head).addScaledVector(forward, Math.cos(cone * 0.72)).addScaledVector(_p, Math.sin(cone * 0.72));
    this.root.quaternion.copy(_q);
    this.root.scale.setScalar(0.85);
    _p.applyQuaternion(_q.invert());
    const a = Math.atan2(_p.y, _p.x);
    this.arrow.rotation.z = a + Math.PI / 2;
    this.arrow.position.set(Math.cos(a) * (0.1 + bob), Math.sin(a) * (0.1 + bob), 0);
    this.panel.mesh.position.set(-Math.cos(a) * 0.24, -Math.sin(a) * 0.05 - 0.02, 0);
  }

  // ---- Working out what is next ----
  private next(): Step | null {
    const d = g.director;
    if (d.state === 'call') {
      const ph = g.items.all.find((i) => i.def.id === 'phone');
      if (d.ringing) return ph ? { text: 'PICK UP THE PHONE', at: ph.pos, skill: 'phone', urgent: !d.save.known.phone && d.callT > 4 } : null;
      return d.heardBefore ? { text: 'HIT THE BELL TO SKIP', at: g.stations.bellAt, skill: 'skip' } : null;
    }
    if (d.state !== 'shift' && d.state !== 'sandbox') return null;
    const threat = this.threat();
    if (threat) return threat;
    const c = d.current;
    if (c && c.asked === 2) {
      const f = this.food(g.stations.order?.order.food ?? []);
      if (f) return f;
      const s = this.checkout(c.brought);
      if (s) return s;
      return { text: 'HIT THE BELL', at: g.stations.bellAt, skill: 'bell' };
    }
    const cash = g.items.all.find((i) => i.def.id === 'cash' && !i.carrier && (i.held || (i.pos.y > TOP - 0.1 && i.pos.z > 1.1)));
    if (cash) return cash.held ? { text: 'MONEY GOES IN THE DRAWER', at: DRAWER, skill: 'cash' } : { text: 'TAKE THE MONEY', at: cash.pos, skill: 'cash' };
    if (d.quiet && g.player.inPit) return { text: g.player.input.xr ? 'GRAB THE EDGE, PULL YOURSELF OVER' : 'SPACE TO JUMP THE COUNTER', at: LEDGE, skill: 'vault' };
    return null;
  }

  private threat(): Step | null {
    let best: Step | null = null;
    let bd = 4.5;
    for (const c of g.cast.monsters) {
      if (c.out || c.pos.z < -5) continue;
      const dist = g.player.dist(c.pos.x, c.pos.z);
      if (dist > bd) continue;
      bd = dist;
      const id = c.brain.kind;
      const [text, skill] = c.phased ? ['WAIT UNTIL IT GLOWS', 'ghost'] : id === 'copycat' && c.frozen ? ['IT FREEZES WHILE YOU WATCH', 'copycat'] : ['HIT IT', 'fight'];
      _p.copy(c.rig.pos[1]).sub(g.player.head).normalize();
      // Something hostile outside your view is always worth a warning.
      const unseen = dist < 2.6 && _p.dot(g.player.forward) < 0.6;
      best = { text: unseen ? 'BEHIND YOU' : text, at: { x: c.rig.pos[1].x, y: c.rig.pos[1].y + 0.12, z: c.rig.pos[1].z }, skill: unseen ? 'fight' : skill, urgent: unseen };
    }
    return best;
  }

  private checkout(goods: Item[]): Step | null {
    const rung = new Map<string, number>();
    for (const s of g.stations.scans) rung.set(s.id, (rung.get(s.id) ?? 0) + 1);
    const left = goods.filter((i) => {
      if (i.gone) return false;
      const n = rung.get(i.def.id) ?? 0;
      if (n) rung.set(i.def.id, n - 1);
      return !n;
    });
    if (!left.length) return null;
    // The scanned one of two identical things is whichever crossed the glass last, so point at the other.
    const it = left.find((i) => i.held) ?? left.sort((a, b) => a.scannedAt - b.scannedAt)[0];
    if (it.held && it.def.id !== 'gun') return { text: 'SWIPE IT OVER THE RED GLASS', at: SCANNER, skill: 'scan' };
    return { text: 'GRAB THIS TO SCAN IT', at: it.pos, skill: 'scan' };
  }

  private food(list: RecipeId[]): Step | null {
    const plates = g.items.inZone(SPOT.serve).filter((i) => !i.held);
    for (const id of list) {
      const r = RECIPES[id];
      const i = plates.findIndex((p) => match(r, g.items.parts(p)).fit > 0.95);
      if (i >= 0) plates.splice(i, 1);
      else return r.fill ? this.drink(r) : id === 'fries' ? this.fries() : this.stack(r);
    }
    return null;
  }

  private loose(id: string, ok: (i: Item) => boolean = () => true) {
    const all = g.items.all.filter((i) => i.def.id === id && !i.parent && !i.carrier && !i.gone && (i.held || i.pos.y > TOP - 0.15) && ok(i));
    return all.find((i) => i.held) ?? all[0];
  }
  private bin(id: string, skill: string): Step {
    return { text: `GRAB A ${NAMES[id].toUpperCase()}`.replace('A CHEESE', 'SOME CHEESE').replace('A LETTUCE', 'SOME LETTUCE'), at: g.stations.bins.find((b) => b.id === id)!.pos, skill };
  }
  private toMat(it: Item, what: string, skill: string): Step {
    return it.held ? { text: 'PUT IT ON THE ORANGE MAT', at: MAT, skill } : { text: `PICK UP THE ${what.toUpperCase()}`, at: it.pos, skill };
  }

  private drink(r: Recipe): Step {
    const skill = 'drink';
    const full = this.loose('cup', (i) => i.fill === r.fill && i.level > 0.45);
    const pouring = g.stations.pouring;
    if (full && (full.held || !pouring)) return this.toMat(full, r.fill!, skill);
    if (!g.stations.lift.which) return { text: 'PULL THE LEVER', at: { x: SPOT.lever.x, y: TOP + 0.42, z: SPOT.lever.z }, skill };
    const tap = g.stations.buttons.find((b) => b.hint === r.fill)!;
    const cup = full ?? this.loose('cup', (i) => i.level < 0.1 || pouring);
    if (!cup) return this.bin('cup', skill);
    const under = Math.hypot(cup.pos.x - tap.pos.x, cup.pos.z - (SPOT.dispenser.z - 0.16)) < 0.1;
    if (under) return pouring ? { text: 'WAIT FOR IT', at: cup.pos, skill } : { text: 'PRESS THE BUTTON', at: tap.pos, skill };
    if (cup.held) return { text: `HOLD IT UNDER THE ${{ coffee: 'BROWN', cola: 'RED', slush: 'BLUE' }[r.fill!]} TAP`, at: { x: tap.pos.x, y: TOP + 0.1, z: SPOT.dispenser.z - 0.16 }, skill };
    return { text: 'PICK UP THE CUP', at: cup.pos, skill };
  }

  private fries(): Step {
    const skill = 'fries';
    const ready = this.loose('fries');
    if (ready) return this.toMat(ready, 'fries', skill);
    const p = this.loose('potato');
    if (!p) return this.bin('potato', skill);
    if (p.held) return { text: 'DROP IT IN THE FRYER', at: FRYER, skill };
    if (inBox(p.pos, SPOT.fryer) && !g.stations.fryer.on) return { text: 'TURN THE FRYER ON', at: g.stations.fryer.pos, skill };
    return inBox(p.pos, SPOT.fryer) ? { text: 'WAIT FOR THE DING', at: FRYER, skill } : { text: 'PICK UP THE POTATO', at: p.pos, skill };
  }

  private stack(r: Recipe): Step {
    const skill = r.base === 'bun' ? 'burger' : 'hotdog';
    const [meat] = r.needs;
    // A base is usable if everything on it so far belongs there.
    const missing = (b: Item) => {
      const want = [...r.needs];
      for (const k of b.stack) {
        const i = want.indexOf(k.def.id);
        if (i < 0 || (k.def.cooks && !done(k))) return null;
        want.splice(i, 1);
      }
      return want;
    };
    const bases = g.items.all.filter((i) => i.def.id === r.base && !i.parent && !i.gone && !i.carrier && (i.held || i.pos.y > TOP - 0.15) && missing(i));
    const base = bases.sort((a, b) => b.stack.length - a.stack.length || +!!a.held - +!!b.held)[0];
    if (!base) return this.bin(r.base, skill);
    const want = missing(base)!;
    const onMat = inBox(base.pos, SPOT.serve) && !base.held;
    if (!base.stack.length && !onMat) return this.toMat(base, NAMES[r.base], skill);
    const n = want[0];
    if (!n) {
      if (r.sauce && !g.items.parts(base).some((p) => p.sauces.includes(r.sauce!))) {
        const bottle = this.loose(r.sauce);
        if (bottle) return bottle.held ? { text: g.player.input.xr ? 'TIP IT OVER AND PULL THE TRIGGER' : 'HOLD CLICK TO SQUEEZE', at: base.pos, skill: 'sauce' } : { text: `GRAB THE ${r.sauce.toUpperCase()}`, at: bottle.pos, skill: 'sauce' };
      }
      return this.toMat(base, r.name, skill);
    }
    const onto: Step = { text: n === meat ? 'STACK IT ON THE BUN' : 'STACK IT ON TOP', at: base.pos, skill };
    if (n === meat) {
      const cooked = this.loose(meat, done);
      if (cooked) return cooked.held ? onto : { text: 'GRAB IT BEFORE IT BURNS', at: cooked.pos, skill, urgent: inBox(cooked.pos, SPOT.grill) };
      const raw = this.loose(meat, (i) => i.cook < 0.8);
      if (!raw) return this.bin(meat, skill);
      if (inBox(raw.pos, SPOT.grill) && !raw.held && !g.stations.grill.on) return { text: 'TURN THE GRILL ON', at: g.stations.grill.pos, skill };
      if (inBox(raw.pos, SPOT.grill) && raw.cook > 0) return { text: 'WAIT UNTIL IT IS BROWN', at: raw.pos, skill };
      return raw.held ? { text: 'PUT IT ON THE GRILL', at: GRILL, skill } : { text: `PICK UP THE ${NAMES[meat].toUpperCase()}`, at: raw.pos, skill };
    }
    // Second bun: not the one being built on.
    const spare = this.loose(n, (i) => i !== base && !i.stack.length);
    if (!spare) return this.bin(n, skill);
    return spare.held ? onto : { text: `PICK UP THE ${NAMES[n].toUpperCase()}`, at: spare.pos, skill };
  }
}
