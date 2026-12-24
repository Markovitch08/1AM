import * as THREE from 'three';
import { g } from '../core/ctx';
import { chance, clamp, pick, rand, wrapPi } from '../core/util';
import type { Item } from '../world/items';
import type { Character } from './character';
import { P } from './look';
import { STRIKE, type Act } from './pose';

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
}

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

    const d = pl.dist(c.pos.x, c.pos.z);
    const mine = c.inPit;
    const theirs = pl.inPit;
    // Small fry nip whenever they like. The swing behind a fake does not wait either.
    const turn = s.dmg < 6 || this.faked || g.time >= Fight.nextTurn;
    if (d < c.reach + 0.12 && this.cd <= 0 && turn && !c.busy && !pl.vaulting) {
      c.play(pick(s.moves));
      if (s.dmg >= 6) Fight.nextTurn = g.time + g.director.tune.turns;
      this.cd = s.cooldown * rand(0.85, 1.4);
      this.faking = !this.faked && chance(s.feint ?? 0);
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
      if (d > Math.max(gap + 0.06, c.reach * 0.8) || Math.abs(off) > 0.35) c.goTo({ x: pl.pos.x + Math.sin(a) * gap, z: pl.pos.z + Math.cos(a) * gap });
      else c.goTo(null);
      if (d > 2.4 && this.throwT <= 0 && chance(s.throws)) this.windUp();
      else if (this.throwT <= 0) this.throwT = rand(1.5, 3);
      return;
    }
    if (mine) {
      if (!c.busy) c.jump({ x: clamp(c.pos.x, -1.8, 1.8), z: 0.85 });
      return;
    }
    const post = { x: clamp(pl.pos.x, -1.9, 1.9), z: 0.95 };
    c.goTo(post);
    if (!c.near(post, 0.7)) return;
    this.vaultT += dt;
    if (s.vaults && this.vaultT > s.vaultAfter && !c.busy) {
      this.vaultT = 0;
      const side = pl.pos.x > 0 ? -1 : 1;
      c.jump({ x: clamp(pl.pos.x + side * 0.95, -1.65, 1.65), z: clamp(pl.pos.z, 2.3, 3.1) });
    } else if (this.throwT <= 0 && !c.busy) {
      if (chance(Math.max(s.throws, s.vaults ? 0 : 0.85))) this.windUp();
      else this.throwT = rand(1.5, 3);
    }
  }

  private striking() {
    const { c, s } = this;
    const win = STRIKE[c.acting];
    if (!win || c.actK < win[0] || c.actK > win[1]) return;
    const parts = c.acting === 'jab' ? [P.LAR] : c.acting === 'hook' ? [P.LAL] : [P.LAL, P.LAR];
    for (const p of parts) {
      _v.set(0, -c.rig.dims.la * 0.5, 0).applyMatrix4(c.rig.bones[p].matrixWorld);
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
          return;
        }
      }
      if (g.player.bodyDist(_v) < 0.27 && c.strikeOnce()) {
        g.player.hurt(s.dmg * rand(0.85, 1.15), c.pos);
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
  /** Drop anything mid-throw when knocked down. */
  drop() {
    const it = this.ammo;
    this.ammo = null;
    if (it && !it.gone && it.carrier) g.items.release(it, it.pos.clone());
  }
}
