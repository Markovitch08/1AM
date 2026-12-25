import * as THREE from 'three';
import { g } from '../core/ctx';
import { MAX_CHARS } from '../core/physics';
import { chance, pick, rand } from '../core/util';
import { DISGUISES, MONSTERS, TRENCH_DISGUISE, type Disguise, type MonsterId } from '../game/monsters';
import type { RecipeId } from '../game/orders';
import { byId, type Person } from '../game/people';
import type { Pt } from '../world/nav';
import { Character } from './character';
import { CustomerBrain } from './customer';
import type { Look } from './look';
import { MonsterBrain } from './monster';

const lookOf = (m: { look: Look; other?: Look }) => (m.other && chance(0.5) ? m.other : m.look);

/** Everyone currently in the world, and how they get in and out of it. */
export class Cast {
  active: Character[] = [];
  private doomed = new Map<Character, number>();

  private slot(): number {
    for (let i = 0; i < MAX_CHARS; i++) if (!this.active.some((c) => c.slot === i)) return i;
    // Full house: sweep up whoever has been on the floor longest.
    const old = this.active.find((c) => c.out);
    if (!old) return -1;
    old.poof(0xcccccc);
    this.active.splice(this.active.indexOf(old), 1);
    return old.slot;
  }
  private door(): Pt {
    return { x: (chance(0.5) ? 1 : -1) * rand(5.5, 8), z: rand(-12.5, -11.5) };
  }

  customer(p: Person, products: number, food: RecipeId[], grudge: boolean, patienceMul: number): CustomerBrain | null {
    const s = this.slot();
    if (s < 0) return null;
    const at = this.door();
    const c = new Character(s, { name: p.name, look: p.look, human: true, hp: p.hp, speed: p.speed, pitch: p.pitch, stance: p.stance }, at, 0);
    const b = new CustomerBrain(c, { person: p, products, food, grudge, patienceMul });
    c.brain = b;
    this.active.push(c);
    return b;
  }

  /** `act` makes it a convincing one, wearing that person. */
  impostor(id: MonsterId, products: number, food: RecipeId[], copy?: string, act?: Person): CustomerBrain | null {
    const s = this.slot();
    if (s < 0) return null;
    const m = MONSTERS[id];
    let d: Disguise = id === 'trench' ? TRENCH_DISGUISE : pick(DISGUISES);
    if (id === 'copycat') {
      const who = byId(copy ?? 'priya');
      d = { name: who.name, look: who.look, greet: ['Hello. It is me again. For the first time.', 'I am back. I was never not here.', 'Hello, Kevin.'], slip: ['I have the same face as before. Count it.', 'You looked away. Do not do that. Do that.', 'We are all so tired of being Priya.'].map((x) => x.replace('Priya', who.name.charAt(0) + who.name.slice(1).toLowerCase())) };
    }
    if (act && id !== 'trench') d = { name: act.name, look: act.look, greet: [], slip: [], act };
    const who = d.act;
    const c = new Character(s, { name: d.name, look: d.look, human: false, hp: 60, speed: who?.speed ?? 1.05, pitch: who?.pitch ?? (id === 'copycat' ? 1 : 0.8), stance: who?.stance ?? 'normal' }, this.door(), 0, true);
    c.goo = m.goo;
    const b = new CustomerBrain(c, { person: null, products, food, disguise: d, as: id, reveal: (x, ambush, rattled) => this.reveal(x, id, ambush, rattled) });
    c.brain = b;
    this.active.push(c);
    return b;
  }

  /** Mask off. */
  /** `rattled`: found out before it was ready, it starts the fight in a worse state. */
  reveal(c: Character, id: MonsterId, ambush = false, rattled = false) {
    const m = MONSTERS[id];
    const p = c.rig.pos[0].clone();
    g.fx.emit('smoke', p, 18, 0x2a2030, 2);
    g.fx.emit('goo', p, 14, m.goo, 2.4);
    const look = id === 'copycat' ? { ...c.rig.look, blank: true } : lookOf(m);
    c.morph(look, { name: m.title, hp: m.hp, speed: m.speed, pitch: m.pitch, stance: m.stance });
    if (rattled) c.hp *= 0.75;
    this.arm(c, id, ambush);
    g.store.flicker(1);
    g.sfx.sting();
    g.sfx.growl(p, m.pitch);
    if (id === 'ghost') g.sfx.wail(p);
    g.director.monsterIn(m);
  }
  private arm(c: Character, id: MonsterId, ambush = false) {
    const m = MONSTERS[id];
    c.human = false;
    c.mood = id === 'copycat' ? 'wrong' : 'angry';
    c.expr = 'calm';
    c.face = null;
    c.walkMul = 1;
    c.goTo(null);
    c.brain = new MonsterBrain(c, m, ambush);
    const line = pick(m.lines);
    if (line) c.say(line, { mood: 'wrong' });
  }

  /** A creature that never bothered with a disguise. */
  monster(id: MonsterId, at?: Pt): Character | null {
    const s = this.slot();
    if (s < 0) return null;
    const m = MONSTERS[id];
    const p = at ?? this.door();
    const c = new Character(s, { name: m.title, look: lookOf(m), human: false, hp: m.hp, speed: m.speed, pitch: m.pitch, stance: m.stance }, p, 0, true);
    this.active.push(c);
    this.arm(c, id);
    if (at) g.fx.emit('smoke', { x: p.x, y: 0.6, z: p.z }, 10, 0x2a2030, 1.6);
    return c;
  }

  expire(c: Character, secs: number) {
    this.doomed.set(c, g.time + secs);
  }

  /** Living people and disguised things, versus open hostiles. */
  get customers() {
    return this.active.filter((c) => c.alive && !c.out && c.brain instanceof CustomerBrain);
  }
  get monsters() {
    return this.active.filter((c) => c.alive && !c.out && c.brain instanceof MonsterBrain);
  }

  clear() {
    for (const h of g.player.hands) if (h.grip?.t === 'char') h.let();
    for (const c of this.active) c.dispose();
    this.active = [];
    this.doomed.clear();
  }

  update(dt: number) {
    for (const [c, t] of this.doomed) {
      if (!c.alive) this.doomed.delete(c);
      else if (g.time > t) {
        this.doomed.delete(c);
        c.poof(0x3a3040, true);
      }
    }
    // Bodies hauled out to the car park have been dealt with.
    for (const c of this.active) if (c.alive && c.out && c.human && c.pos.z < -8.5) this.doomed.set(c, Math.min(this.doomed.get(c) ?? 1e9, g.time + 4));
    for (const c of [...this.active]) if (c.alive) c.update(dt);
    if (this.active.some((c) => !c.alive)) this.active = this.active.filter((c) => c.alive);

    for (const it of [...g.items.all]) {
      if (!it.hostile || it.carrier) continue;
      if (it.held) it.hostile = null;
      else if (g.player.bodyDist(it.pos) < 0.2) {
        it.hostile = null;
        g.player.hurt(5 + it.def.mass * 7, it.pos);
      }
    }
  }

  settle(dt: number) {
    for (const c of this.active) {
      if (!c.alive) continue;
      c.settle(dt);
      if (!g.lowPower) continue;
      const t = c.rig.pos;
      g.fx.shadow(t[0], 0.3 * c.rig.dims.s);
      if (c.standing) {
        g.fx.shadow(t[7], 0.14 * c.rig.dims.s);
        g.fx.shadow(t[9], 0.14 * c.rig.dims.s);
      }
    }
  }

  headOf = (who: object, out: THREE.Vector3): boolean => {
    if (who instanceof Character) {
      if (!who.alive) return false;
      out.copy(who.rig.pos[1]);
      out.y += who.rig.dims.head * 0.9;
      return true;
    }
    const p = who as { bubbleAt?: THREE.Vector3 };
    if (p.bubbleAt) {
      out.copy(p.bubbleAt);
      return true;
    }
    return false;
  };
}
