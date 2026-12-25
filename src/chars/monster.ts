import * as THREE from 'three';
import { g } from '../core/ctx';
import { chance, clamp, pick, rand } from '../core/util';
import type { Monster } from '../game/monsters';
import type { Brain, Character, HitSource } from './character';
import { Fight } from './fight';

const _v = new THREE.Vector3();

/** A creature that has stopped pretending. */
export class MonsterBrain implements Brain {
  fight: Fight;
  readonly kind: string;
  private t = 0;
  private roar = 0.9;
  private phaseT = rand(1, 2.5);
  private summoned = 0;
  private bangT = 0;
  constructor(readonly c: Character, readonly m: Monster, ambush = false) {
    const t = g.director.tune;
    this.kind = m.id;
    c.goo = m.goo;
    c.heft = m.heft;
    c.limp = m.limp;
    c.tells = { still: false, mute: false, crook: 0, sideways: false };
    c.strafe = false;
    this.fight = new Fight(c, {
      dmg: m.dmg,
      moves: m.moves,
      cooldown: m.cooldown * t.cooldown,
      vaultAfter: m.vaultAfter * t.vault,
      vaults: true,
      throws: m.throws,
      feint: t.feint,
      flanks: true,
      skill: m.brawl * t.brawl,
      psychic: m.id === 'ghost' || m.id === 'boss',
      taunts: () => pick(m.lines),
      onStrike: m.id === 'boss' ? () => this.quake() : undefined,
    });
    if (ambush) {
      this.roar = 0.3;
      this.fight.rush();
    }
  }

  private lookT = 0;
  private shutOut = false;
  think(dt: number) {
    const { c, m } = this;
    this.t += dt;
    if (this.roar > 0) {
      this.roar -= dt;
      c.face = g.player.pos;
      return;
    }
    // Locked out: go through the door instead of around it.
    if (c.pos.z < -5 && (this.lookT -= dt) <= 0) {
      this.lookT = 0.5;
      this.shutOut = !c.canReach({ x: 0, z: -4 });
    }
    if (c.pos.z < -5 && this.shutOut) {
      c.goTo({ x: 0, z: -5.5 });
      if (c.near({ x: 0, z: -5.5 }, 0.8)) {
        c.face = { x: 0, y: 1, z: 0 };
        this.bangT -= dt;
        if (this.bangT <= 0) {
          this.bangT = 1.1;
          c.play('slam');
          g.sfx.crash({ x: 0, y: 1.2, z: -5 });
          g.store.flicker(0.3);
          g.store.door.impact(2.5, { x: 0, y: 0.5, z: 5 });
        }
      }
      return;
    }

    if (m.id === 'ghost') {
      this.phaseT -= dt;
      const attacking = c.acting === 'slam' || c.acting === 'jab' || c.acting === 'throw';
      if (attacking && c.phased) this.setPhased(false, 1.2);
      if (this.phaseT <= 0 && !attacking) this.setPhased(!c.phased, c.phased ? rand(2.2, 3.4) : rand(1.4, 2.4));
    }
    if (m.id === 'copycat') {
      // Weeping-angel rules: seen things stand still.
      const h = g.player.head;
      _v.copy(c.rig.pos[0]).sub(h);
      const d = _v.length();
      const seen = _v.normalize().dot(g.player.forward) > (g.player.input.xr ? 0.72 : 0.78) && d < 14 && g.player.down <= 0;
      if (seen !== c.frozen) {
        c.frozen = seen;
        if (!seen && chance(0.4)) g.sfx.clack(c.pos, 3);
      }
      c.expr = d < 1.6 ? 'wrong' : 'calm';
      if (c.frozen) return;
    }
    if (m.id === 'boss') {
      const stage = c.hp < c.maxHp * 0.33 ? 2 : c.hp < c.maxHp * 0.66 ? 1 : 0;
      if (stage > this.summoned) {
        this.summoned = stage;
        c.say(stage === 1 ? 'INTERNS! TO ME!' : 'UNPAID! OVERTIME!', { mood: 'angry' });
        g.store.flicker(1.2);
        for (let i = 0; i < stage; i++) g.cast.monster('gremlin', { x: rand(-2, 2), z: rand(-4, -2) });
      }
    }
    this.fight.think(dt);
  }

  private setPhased(on: boolean, secs: number) {
    const { c } = this;
    this.phaseT = secs;
    if (c.phased === on) return;
    c.phased = on;
    c.rig.setGroups(on);
    c.rig.mat.opacity = on ? 0.24 : 0.92;
    c.rig.mat.emissive.setHex(on ? 0x10303c : 0x3fb4d8);
    if (!on) g.sfx.wail(c.pos);
  }

  /** The boss hits the floor hard enough to move the furniture. */
  private quake() {
    const { c } = this;
    if (c.acting !== 'slam') return;
    const p = c.pos.clone().setY(0.4);
    g.sfx.crash(p);
    g.fx.emit('dust', p, 18, 0xb8b09a, 3);
    g.physics.overlap(p, 2, 0xffffffff, (e) => {
      if (e.type !== 'furn' && e.type !== 'item') return;
      if (e.type === 'item') {
        if (e.ref.pinned || e.ref.held) return;
        e.ref.wake();
      }
      const t = e.body.translation();
      if (e.type === 'furn') return e.ref.loosen({ x: (t.x - p.x) * 4, y: 0, z: (t.z - p.z) * 4 }, true);
      e.ref.notTheirFault = true;
      _v.set(t.x - p.x, 0, t.z - p.z).normalize().setY(1.1).multiplyScalar(e.body.mass() * 2.6);
      e.body.applyImpulse(_v, true);
    });
  }

  hurt(_d: number, _s: HitSource) {
    const { c } = this;
    // Shrugged off mid-swing, it carries on with what it was doing.
    if (!c.busy) {
      this.fight.drop();
      this.fight.answer(0.3);
    }
    if (this.roar > 0) this.roar = 0;
    if (chance(0.35)) g.sfx.growl(c.pos, c.pitch * 1.6);
  }
  blocked() {
    const { c } = this;
    g.sfx.clack(c.rig.pos[1], 7, true);
    g.fx.emit('spark', c.rig.pos[1], 7, 0xffffff, 2.4);
    this.fight.blocked();
  }
  loose() {
    this.fight.answer(0.15);
  }
  grabbed() {
    this.fight.drop();
    if (!this.c.talking && chance(0.6)) this.c.say(this.m.id === 'gremlin' ? 'PUT US DOWN!' : 'UNHAND THE MERCHANDISE.', { mood: 'angry' });
  }
  sauced() {
    if (!this.c.talking && !this.c.frozen) this.c.say('DO NOT SEASON ME.', { mood: 'angry' });
  }
  out() {
    const { c, m } = this;
    this.fight.drop();
    if (c.phased) this.setPhased(false, 99);
    const last = pick(m.dying);
    if (last) {
      g.sfx.babble(c.pos, last, c.pitch, 'wrong');
      g.ui.say(c, last, 2.6, 'wrong', c.name);
    }
    g.sfx.growl(c.pos, c.pitch);
    if (m.id === 'trench') {
      // Surprise.
      const p = c.pos.clone();
      c.poof(0xb08d58);
      g.sfx.pop(p);
      for (let i = 0; i < 2; i++) {
        const a = (i / 2) * Math.PI * 2;
        const k = g.cast.monster('gremlin', { x: clamp(p.x + Math.cos(a) * 0.4, -5, 5), z: p.z + Math.sin(a) * 0.4 });
        if (k && i === 0) k.say('RUN! NO WAIT. BITE!', { mood: 'angry' });
      }
    } else g.cast.expire(c, m.id === 'boss' ? 3.5 : rand(4.5, 7));
    g.director.monsterOut(m, c);
  }
}
