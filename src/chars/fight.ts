import * as THREE from 'three';
import { g } from '../core/ctx';
import { chance, clamp, pick, rand, wrapPi } from '../core/util';
import type { Item } from '../world/items';
import type { Character } from './character';
import { P } from './look';
import { STRIKE, type Act } from './pose';

/** Where on a swinging forearm to check, elbow to wrist, and how close to the middle of the player counts. */
const STRIKER = [[0.5, 0.27], [0.75, 0.24], [1, 0.22]];

export interface FightStyle {
  dmg: number;
  moves: Act[];
  cooldown: number;
  vaultAfter: number;
  vaults: boolean;
  throws: number;
  /** Odds of faking a swing to draw the guard, then throwing a real one. */
  feint?: number;
  /** Spreads out around the player with others of its kind. */
  flanks?: boolean;
  /** Can conjure something to throw if nothing is in reach. */
  psychic?: boolean;
  taunts: () => string;
  onStrike?: () => void;
  /** 0 to 1: how much it knows about fighting. Strings of blows, footwork, covering up, going round your guard. */
  skill?: number;
}
/** What follows what. Every string starts slowly enough to see coming. */
const STRINGS: Act[][] = [['jab', 'hook'], ['jab', 'gut'], ['hook', 'backhand'], ['gut', 'hook'], ['jab', 'hook', 'slam'], ['hook', 'backhand', 'gut']];
const FOLLOW = 0.72;
const TALL = 1.06;

const _v = new THREE.Vector3();

/** Shared brawling behaviour for anyone, human or otherwise, who has decided to hit the clerk. */
export class Fight {
  private cd = rand(0.4, 1);
  private vaultT = 0;
  private throwT = rand(1.5, 3);
  private tauntT = rand(3, 7);
  private ammo: Item | null = null;
  private static nextTurn = 0;
  private faking = false;
  private faked = false;
  /** The rest of the string it is part way through. */
  private string: Act[] = [];
  private follow = false;
  private coverT = 0;
  private counter = false;
  private side = chance(0.5) ? 1 : -1;
  private sideT = rand(1, 2);
  age = 0;
  constructor(readonly c: Character, readonly s: FightStyle) {}

  /** Come straight over the counter and swing, without the usual sizing up. */
  rush() {
    this.vaultT = this.s.vaultAfter;
    this.cd = 0;
  }
  /** Where to stand: straight in when alone, spread around the player when not. */
  private angle(own: number): number {
    const { c } = this;
    const pl = g.player;
    if (!this.s.flanks || pl.inPit) return own;
    const gang = g.cast.monsters.filter((m) => !m.inPit && pl.dist(m.pos.x, m.pos.z) < 4);
    if (gang.length < 2) return own;
    // Fan out around the middle of the group in the order they already stand, so nobody has to push past anybody.
    const at = gang.map((m) => Math.atan2(m.pos.x - pl.pos.x, m.pos.z - pl.pos.z));
    const mid = Math.atan2(at.reduce((n, a) => n + Math.sin(a), 0), at.reduce((n, a) => n + Math.cos(a), 0));
    const off = at.map((a) => wrapPi(a - mid));
    const mine = off[gang.indexOf(c)];
    const place = off.filter((o) => o < mine).length;
    return mid + (place - (gang.length - 1) / 2) * 1.15;
  }

  think(dt: number) {
    const { c, s } = this;
    const pl = g.player;
    this.age += dt;
    this.cd -= dt;
    this.throwT -= dt;
    this.tauntT -= dt;
    c.face = pl.pos;
    if (this.tauntT <= 0 && !c.talking) {
      this.tauntT = rand(7, 13);
      c.say(s.taunts());
    }
    this.throwing();
    if (pl.down > 0) {
      c.goTo(null);
      return;
    }
    this.striking();
    const skill = s.skill ?? 0;
    if (skill > 0) this.defend(dt, skill);

    const d = pl.dist(c.pos.x, c.pos.z);
    const mine = c.inPit;
    const theirs = pl.inPit;
    // Small fry nip whenever they like. The swing behind a fake does not wait either.
    const turn = s.dmg < 6 || this.faked || g.time >= Fight.nextTurn;
    // The rest of a string comes straight after, as long as the last one was not stopped and they are still there.
    if (this.string.length && c.actK > 0.74 && STRIKE[c.acting]) {
      if (d < c.reach + 0.35 && !pl.vaulting) {
        c.play(this.string.shift()!, 1.2 + skill * 0.1);
        this.follow = true;
        Fight.nextTurn = Math.max(Fight.nextTurn, g.time + g.director.tune.turns);
        this.cd = Math.max(this.cd, s.cooldown);
      } else this.string = [];
    }
    // Hanging back from a bat only gets you hit by a bat.
    const armed = pl.hands.some((h) => h.grip?.t === 'item' && (h.grip.item.def.hurt ?? 0) > 1.3);
    if (skill > 0 && this.cd <= 0 && turn && !c.busy && !pl.vaulting && mine === theirs && d > c.reach + 0.2 && d < 2.1 && c.rig.dims.s > 0.7 && chance(dt * (armed ? 14 : 1.6) * skill)) {
      c.play('lunge');
      this.follow = false;
      Fight.nextTurn = g.time + g.director.tune.turns;
      this.cd = s.cooldown * (armed ? rand(0.8, 1.1) : rand(1.1, 1.6));
    }
    if (d < c.reach + 0.12 && this.cd <= 0 && turn && !c.busy && !pl.vaulting) {
      this.string = skill > 0 && chance(0.25 + skill * 0.6) ? this.plan(skill) : [];
      this.follow = false;
      c.play(this.string.shift() ?? (skill > 0 && this.high() && chance(skill) ? 'gut' : pick(s.moves)), (this.counter ? 1.25 : 1) + skill * 0.12);
      this.counter = false;
      if (s.dmg >= 6) Fight.nextTurn = g.time + g.director.tune.turns;
      this.cd = s.cooldown * rand(0.85, 1.4);
      this.faking = !this.faked && chance(s.feint ?? 0);
      if (this.faking) this.string = [];
      this.faked = this.faking;
    }
    if (this.faking && c.actK > 0.4) {
      this.faking = false;
      c.cancel();
      this.cd = 0.16;
    }
    if (mine === theirs) {
      this.vaultT = 0;
      // Close in to just inside arm's reach, but do not stand inside the player.
      // Small things have to get right in among the shins.
      const gap = c.rig.dims.s < 0.7 ? 0.36 : Math.max(0.55, c.reach * 0.62);
      // Circle round to a place in the ring a step at a time, never through the player.
      const own = Math.atan2(c.pos.x - pl.pos.x, c.pos.z - pl.pos.z);
      const off = wrapPi(this.angle(own) - own);
      const a = own + clamp(off, -0.6, 0.6);
      if (skill > 0 && (this.cd > 0.35 || !turn) && d < 2.4 && !c.busy) {
        // Between swings: back out of range and circle, looking for the way in.
        this.sideT -= dt;
        if (this.sideT <= 0) {
          this.sideT = rand(1.2, 2.6);
          this.side *= -1;
        }
        c.strafe = true;
        const out = armed ? c.reach + 0.05 : c.reach + 0.1 + skill * 0.25;
        const b = a + this.side * 0.45;
        c.goTo({ x: pl.pos.x + Math.sin(b) * out, z: pl.pos.z + Math.cos(b) * out });
        return;
      }
      c.strafe = skill > 0 && d < 1.8;
      if (d > Math.max(gap + 0.06, c.reach * 0.8) || Math.abs(off) > 0.35) c.goTo({ x: pl.pos.x + Math.sin(a) * gap, z: pl.pos.z + Math.cos(a) * gap });
      else c.goTo(null);
      if (d > 2.4 && this.throwT <= 0 && chance(s.throws)) this.windUp();
      else if (this.throwT <= 0) this.throwT = rand(1.5, 3);
      return;
    }
    if (mine) {
      if (!c.busy) c.jump({ x: clamp(c.pos.x, -1.1, 1.1), z: 0.85 });
      return;
    }
    const post = { x: clamp(pl.pos.x, -1.2, 1.2), z: 0.95 };
    c.goTo(post);
    if (!c.near(post, 0.7)) return;
    this.vaultT += dt;
    if (s.vaults && this.vaultT > s.vaultAfter && !c.busy) {
      this.vaultT = 0;
      const side = pl.pos.x > 0 ? -1 : 1;
      c.jump({ x: clamp(pl.pos.x + side * 0.85, -0.88, 0.88), z: clamp(pl.pos.z, 2.25, 2.85) });
    } else if (this.throwT <= 0 && !c.busy) {
      if (chance(Math.max(s.throws, s.vaults ? 0 : 0.85))) this.windUp();
      else this.throwT = rand(1.5, 3);
    }
  }

  private striking() {
    const { c, s } = this;
    const dmg = s.dmg * (this.follow ? FOLLOW : 1);
    const win = STRIKE[c.acting];
    if (!win || c.actK < win[0] || c.actK > win[1]) return;
    const parts = c.acting === 'jab' || c.acting === 'gut' ? [P.LAR] : c.acting === 'hook' || c.acting === 'backhand' ? [P.LAL] : [P.LAL, P.LAR];
    for (const p of parts)
      // From the middle of the forearm to the fist: with long arms, it is the far end that gets there.
      for (const [along, near] of STRIKER) {
        _v.set(0, -c.rig.dims.la * along, 0).applyMatrix4(c.rig.bones[p].matrixWorld);
        // Raised fists stop a punch.
        for (const h of g.player.hands) {
          const up = g.player.input.xr || h.squeeze > 0.5;
          if (up && h.pos.distanceTo(_v) < 0.17 && c.strikeOnce()) {
            c.rig.muscle[p] = 0.1;
            c.rig.muscle[p - 1] = 0.3;
            g.sfx.clack(_v, 7, true);
            g.fx.emit('spark', _v, 8, 0xffffff, 3);
            h.pulse(0.7, 60);
            this.cd += 0.5;
            // Stopping one stops the lot.
            this.string = [];
            return;
          }
        }
        if (g.player.bodyDist(_v) < near && c.strikeOnce()) {
          g.player.hurt(dmg * rand(0.85, 1.15), c.pos);
          s.onStrike?.();
          return;
        }
      }
    if (c.actK > win[1] - 0.05) s.onStrike && c.strikeOnce() && s.onStrike();
  }

  private windUp() {
    const { c, s } = this;
    this.throwT = rand(2.2, 4.4);
    if (c.busy) return;
    let it = g.items.nearest(c.pos.clone().setY(1), 1.9, (i) => !i.held && !i.pinned && !i.hostile && i.def.mass < (c.rig.dims.s > 1.3 ? 4 : 1.3) && i.def.id !== 'cash' && i.def.id !== 'gun' && !i.stack.length);
    if (!it && s.psychic) it = g.items.spawn(pick(['soup', 'cola', 'chips', 'pet']), c.rig.pos[P.LAR]);
    if (!it) return;
    this.ammo = it;
    it.brought = false;
    c.give(it);
    c.play('throw');
  }
  private throwing() {
    const it = this.ammo;
    if (!it) return;
    const { c } = this;
    if (it.gone) {
      this.ammo = null;
      return;
    }
    if (c.acting === 'throw' && c.actK < 0.54) return;
    this.ammo = null;
    const from = it.pos.clone();
    if (c.acting !== 'throw') {
      g.items.release(it, from);
      return;
    }
    const to = _v.copy(g.player.head).setY(g.player.head.y - 0.12);
    const d = to.distanceTo(from);
    const t = d / 7.5;
    g.items.release(it, from, { x: (to.x - from.x) / t, y: (to.y - from.y) / t + 4.9 * t, z: (to.z - from.z) / t });
    it.hostile = c;
    it.notTheirFault = true;
    g.sfx.whoosh(from, 1);
  }
  /** The player has their hands up in front of their face. */
  private high() {
    const { head, hands } = g.player;
    return hands.some((h) => h.pos.y > head.y - 0.38 && Math.hypot(h.pos.x - head.x, h.pos.z - head.z) < 0.6);
  }
  /** Pick a string that starts wherever the guard is not. */
  private plan(skill: number): Act[] {
    const low = this.high();
    const fit = STRINGS.filter((x) => (x.length < 3 || skill > 0.6) && (x[0] === 'gut') === low);
    const string = pick(low && chance(0.35) ? STRINGS.slice(0, 4) : fit);
    // The big ones' backhand goes clean over a person's head.
    return string.map((a) => (a === 'backhand' && this.c.rig.dims.s > TALL ? 'hook' : a));
  }

  /** Watch the player's fists, and do something about it. */
  private defend(dt: number, skill: number) {
    const { c } = this;
    this.coverT -= dt;
    // Mid-swing is the time to hit it.
    if (this.coverT > 0 || c.busy) return;
    const head = c.rig.pos[P.HEAD];
    for (const h of g.player.hands) {
      _v.copy(head).sub(h.pos);
      const d = _v.length();
      const closing = h.vel.dot(_v) / (d || 1);
      // Whatever is in the hand gets there before the hand does.
      const long = h.grip?.t === 'item' && (h.grip.item.def.hurt ?? 0) > 1.3 ? 0.75 : 0;
      if (closing < 1.8 || d > 1 + long || (d - long) / closing > 0.3) continue;
      // One reaction per flurry: the second punch, or the one to the stomach, gets there.
      this.coverT = rand(1.1, 2.1) - skill * 0.5;
      if (!chance(0.27 + skill * 0.45)) return;
      c.play(chance(0.6) ? 'guard' : 'sway');
      return;
    }
  }
  /** Hurt, or just up off the floor: hit back rather than stand there. */
  answer(soon: number) {
    if (chance(0.35 + (this.s.skill ?? 0) * 0.6)) this.cd = Math.min(this.cd, soon);
  }
  /** It caught one on the arms, and would like to give it back. */
  blocked() {
    if (!chance((this.s.skill ?? 0) * 0.7)) return;
    this.counter = true;
    this.cd = Math.min(this.cd, 0.1);
  }

  /** Drop anything mid-throw when knocked down. */
  drop() {
    this.string = [];
    this.counter = false;
    const it = this.ammo;
    this.ammo = null;
    if (it && !it.gone && it.carrier) g.items.release(it, it.pos.clone());
  }
}
