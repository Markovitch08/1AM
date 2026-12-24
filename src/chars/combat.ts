import * as THREE from 'three';
import { g } from '../core/ctx';
import { velocityAt, type Ent } from '../core/physics';
import { clamp, rand } from '../core/util';
import type { Hand } from '../player/hand';
import type { Item } from '../world/items';
import type { Furn } from '../world/store';
import type { Character } from './character';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Swing damage for a fist moving at `speed` m/s. */
export const fistDamage = (speed: number) => clamp(3 + (speed - 1.3) * 2.8, 0, 15);
export const itemDamage = (speed: number, mass: number, hurt = 1) => clamp((speed - 1.6) * 1.6 * Math.sqrt(mass) * hurt, 0, 30);

/** A fist or a weapon rattles against a body several times on its way past. Only the best of those counts. */
const swings = new WeakMap<object, { c: Character; t: number; dmg: number }>();
function swing(by: object, c: Character, dmg: number, secs: number): number {
  const was = swings.get(by);
  if (was && was.c === c && g.time - was.t < secs) {
    const more = dmg - was.dmg;
    if (more < 3) return 0;
    was.dmg = dmg;
    return more;
  }
  swings.set(by, { c, t: g.time, dmg });
  return dmg;
}

/** Every physical contact in the game comes through here and decides who gets hurt and what breaks. */
export function onContact(a: Ent, b: Ent) {
  if (b.type === 'char' && a.type !== 'char') [a, b] = [b, a];
  else if (a.type !== 'char' && (b.type === 'hand' || (b.type === 'item' && a.type !== 'hand'))) [a, b] = [b, a];

  if (a.type === 'furn' && b.type === 'furn') a.ref.stirredAt = b.ref.stirredAt = Math.max(a.ref.stirredAt, b.ref.stirredAt);
  if (a.type === 'char') {
    const c = a.ref as Character;
    if (!c.alive) return;
    if (b.type === 'hand') return punch(c, a.part, b.ref as Hand);
    if (b.type === 'item') return struck(c, a.part, b);
    if (b.type === 'char') {
      const o = b.ref as Character;
      if (o === c || (!c.flying && !o.flying)) return;
      const v = _d.copy(a.pv).sub(b.pv);
      const s = v.length();
      if (s < 3) return;
      const dir = v.clone().normalize();
      o.hit(b.part, clamp((s - 2) * 3.4, 0, 26), dir, s / 7, 'char');
      c.hit(a.part, clamp((s - 2) * 2, 0, 16), dir.negate(), s / 10, 'char');
      if (s > 4) (c.flying ? o : c).knockDown(1.5);
      g.sfx.punch(c.rig.pos[a.part], s / 7);
      return;
    }
    if (b.type === 'furn' && !c.flying) {
      // The scenery coming to them.
      velocityAt(b, c.rig.pos[a.part], _a);
      const fall = _a.length();
      // Only if somebody sent it: a loose shelf they brushed against is not an attack.
      if (fall > 1.6 && g.time - (b.ref as Furn).stirredAt < 3 && c.hit(a.part, clamp(fall * 7, 8, 30), _a.clone(), fall / 3, (b.ref as Furn).notTheirFault ? 'world' : 'item')) {
        c.knockDown(1.8);
        g.sfx.punch(c.rig.pos[a.part], 1);
        return;
      }
    }
    // Into the scenery.
    const s = a.pv.length();
    if (s < 2.4 || (c.body === 'up' && !c.flying)) return;
    const dir = _d.copy(a.pv).normalize().clone();
    const vel = a.pv.clone();
    let broke = false;
    if (b.type === 'panel' || b.type === 'furn') {
      const heft = c.flying ? 2.3 : 1.4;
      broke = b.ref.impact(s * heft * (a.part === 0 ? 1.15 : 0.95), vel);
      if (broke) c.rig.carryThrough(0.78);
    }
    c.hit(a.part, clamp((s - 2.4) * 3.6, 0, 24), dir, s / 9, 'world');
    if (!broke) g.sfx.clack(c.rig.pos[a.part], s * 1.3, true);
    return;
  }

  if (a.type === 'hand') {
    const h = a.ref as Hand;
    if (b.type === 'item' && (b.ref as Item).hostile) {
      // Swatted out of the air.
      (b.ref as Item).hostile = null;
      g.sfx.clack(h.pos, 6);
      h.pulse(0.7, 50);
    }
    if (h.grip || g.player.vaulting) return;
    const s = h.speed;
    if (s < 1.2) return;
    if (b.type === 'panel' || b.type === 'furn') {
      b.ref.impact(s * 1.05, h.vel);
      g.sfx.punch(h.pos, s / 8);
      h.pulse(s / 7, 50);
    } else if (b.type === 'item') {
      (b.ref as Item).wake();
      if ((b.ref as Item).def.id === 'radio') g.director.smackRadio();
      (b.ref as Item).nudgedAt = -9;
      (b.ref as Item).notTheirFault = false;
      h.pulse(s / 10, 25);
      g.sfx.clack(h.pos, s);
      if ((b.ref as Item).stack.length && s > 2.5) g.items.burst(b.ref, h.vel);
    } else if (b.type === 'static') h.pulse(0.2, 20);
    return;
  }

  if (a.type === 'item') {
    const it = a.ref as Item;
    if (it.gone) return;
    velocityAt(a, b.body.translation(), _a);
    if (b.type !== 'static' && b.type !== 'panel') _a.sub(b.pv);
    // For big static things the body-centre point is meaningless; use the item's own speed.
    if (b.type === 'static' || b.type === 'panel' || b.type === 'furn') _a.copy(a.pv);
    const s = _a.length();
    if (s < 0.9) return;
    if (b.type === 'panel' || b.type === 'furn') b.ref.impact(s * it.def.mass * 1.6 * (it.def.hurt ?? 1), a.pv, it.notTheirFault);
    if (it.def.metal || (b.type === 'item' && (b.ref as Item).def.metal && s > 2.4)) g.sfx.metal(it.pos, clamp(s / 9, 0.05, 0.7));
    else g.sfx.clack(it.pos, s * 0.8, it.def.mass > 0.8);
    if (b.type === 'static' || (b.type === 'item' && (b.ref as Item).held)) it.hostile = null;
    if (it.held) {
      const h = it.held as Hand;
      if (s > 2) h.pulse?.(clamp(s / 9, 0, 0.8), 35);
    }
    wreck(it, s, a.pv);
    // Food dropped onto an open bun lands on it. Either of the two may be the one on top: with two buns only the attempt tells.
    if (b.type === 'item' && !it.gone && s < 3.5) {
      const lands = (x: Item, on: Item) => !x.held && !!x.def.stack && !!on.def.base && g.items.tryStack(x);
      const o = b.ref as Item;
      if (!lands(it, o)) lands(o, it);
    }
  }
}

/** Fragile things shatter, stacked things come apart. */
function wreck(it: Item, s: number, vel: THREE.Vector3) {
  if (it.gone) return;
  if (it.def.fragile && s > 6) {
    const p = it.pos.clone();
    g.sfx.glass(p);
    g.fx.emit('goo', p, 9, 0xc9a24a, 2);
    for (let i = 0; i < 4; i++) g.fx.chunk(p, { x: rand(0.03, 0.06), y: rand(0.03, 0.07), z: 0.006 }, 0x7a4214, { x: rand(-2, 2), y: rand(0.5, 3), z: rand(-2, 2) });
    g.player.dropItem(it);
    g.items.remove(it);
  } else if (it.stack.length && s > 3.4) g.items.burst(it, vel);
}

function punch(c: Character, part: number, h: Hand) {
  if (h.grip || g.player.vaulting) return;
  const s = h.speed;
  // Brushing past somebody's arm on the way to their shopping is not a punch.
  const reaching = h.squeeze < 0.5 && c.human && c.stance !== 'fight';
  if (s < (reaching ? 2.4 : 1.3)) return;
  _b.copy(h.vel).normalize();
  const dmg = swing(h, c, fistDamage(s), 0.22);
  if (!dmg || !c.hit(part, dmg, _b, s / 5.5, 'fist')) return;
  h.pulse(clamp(s / 6, 0.3, 1), 70);
  g.sfx.punch(c.rig.pos[part], s / 5.5);
}

function struck(c: Character, part: number, e: Ent) {
  const it = e.ref as Item;
  if (it.gone || it.hostile === c || it.carrier) return;
  const p = c.rig.pos[part];
  velocityAt(e, p, _a);
  let s = _a.length();
  if (it.held) {
    // Follow the real hand for held weapons: the body's own velocity is capped by the chase.
    const h = it.held as Hand;
    s = Math.max(s, h.speed ?? 0);
  }
  // They walked into it, or knocked it with an elbow, and it bounced back: nobody attacked them.
  if (it.held || it.hostile) it.nudgedAt = -9;
  else if (s < 2) it.nudgedAt = g.time;
  if (s < 2 || g.time - it.nudgedAt < 1.5) return;
  _b.copy(_a).normalize();
  // Something moving away from the body is not hitting it.
  if (_b.dot(_d.copy(p).sub(it.pos)) < -0.02) return;
  let dmg = itemDamage(s, it.def.mass, it.def.hurt);
  // A loo roll rolling off a shelf is not an assault.
  if (dmg < 1.6 && !it.held) return;
  if (it.held && !(dmg = swing(it, c, dmg, 0.4))) return;
  if (c.hit(part, dmg, _b, (s / 7) * clamp(Math.sqrt(it.def.mass) * (it.def.hurt ?? 1), 0.25, 1.5), it.notTheirFault ? 'world' : 'item')) {
    if (it.def.metal) g.sfx.metal(p, 0.7);
    g.sfx.punch(p, clamp((s / 8) * (it.def.hurt ?? 0.7), 0.2, 1.3));
    if (it.held) (it.held as Hand).pulse?.(0.9, 70);
  }
  wreck(it, s * 1.2, _a);
}
