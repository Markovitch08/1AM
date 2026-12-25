import { clamp, lerp, smooth } from '../core/util';

/** Joint angles in radians. Arms are [forward raise, sideways raise, elbow bend]; legs are [forward raise, knee bend]. */
export interface Pose {
  lift: number;
  shift: number;
  lean: number;
  twist: number;
  roll: number;
  nod: number;
  look: number;
  tilt: number;
  /** How far the arms swing in towards each other: at 1 the fists meet. */
  meet: number;
  armL: [number, number, number];
  armR: [number, number, number];
  legL: [number, number];
  legR: [number, number];
}
export type Stance = 'normal' | 'old' | 'angry' | 'fight' | 'creep' | 'long' | 'float' | 'small' | 'frozen' | 'carry';
export type Act = 'none' | 'jab' | 'hook' | 'slam' | 'throw' | 'point' | 'reach' | 'shrug' | 'fist' | 'twitch' | 'vault' | 'headspin' | 'wave' | 'gut' | 'backhand' | 'lunge' | 'guard' | 'sway';
export const ACT_TIME: Record<Act, number> = { none: 0, jab: 0.95, hook: 1.1, slam: 1.35, throw: 0.95, point: 1.2, reach: 0.9, shrug: 1.1, fist: 1.6, twitch: 0.5, vault: 0.8, headspin: 2.8, wave: 1.4, gut: 1, backhand: 0.9, lunge: 1.25, guard: 0.62, sway: 0.6 };
/** When, as a fraction of the action, a melee swing connects. */
export const STRIKE: Partial<Record<Act, [number, number]>> = { jab: [0.5, 0.68], hook: [0.5, 0.7], slam: [0.5, 0.72], gut: [0.5, 0.7], backhand: [0.48, 0.7], lunge: [0.46, 0.7] };

export const newPose = (): Pose => ({ lift: 0, shift: 0, lean: 0, twist: 0, roll: 0, nod: 0, look: 0, tilt: 0, meet: 0, armL: [0, 0, 0], armR: [0, 0, 0], legL: [0, 0], legR: [0, 0] });

export interface PoseIn {
  t: number;
  seed: number;
  stance: Stance;
  /** Distance walked so far and current speed, in body heights. */
  walk: number;
  speed: number;
  act: Act;
  actT: number;
  headYaw: number;
  headPitch: number;
  talking: boolean;
  wobble: number;
  /** Can hardly stand, 0 to 1. */
  drunk: number;
  /** How far round the head can go. */
  neck: number;
}

const set2 = (a: [number, number], x: number, y: number) => {
  a[0] = x;
  a[1] = y;
};
const set3 = (a: [number, number, number], x: number, y: number, z: number) => {
  a[0] = x;
  a[1] = y;
  a[2] = z;
};
const mix3 = (a: [number, number, number], x: number, y: number, z: number, k: number) => set3(a, lerp(a[0], x, k), lerp(a[1], y, k), lerp(a[2], z, k));

/** Procedural animation: everything a character does short of being hit. */
export function animate(o: Pose, i: PoseIn): Pose {
  const { t, seed } = i;
  const go = clamp(i.speed / 1.1, 0, 1.5);
  const ph = i.walk * 6.2;
  const br = Math.sin(t * 1.9 + seed);
  const slow = i.stance === 'old' ? 0.55 : i.stance === 'creep' || i.stance === 'long' ? 0.8 : 1;

  // Walk cycle.
  const sw = Math.sin(ph) * 0.52 * Math.min(1, go) * slow;
  const kn = (p: number) => Math.max(0, Math.cos(p)) * 0.85 * Math.min(1, go) * slow;
  set2(o.legL, sw, kn(ph) + 0.03);
  set2(o.legR, -sw, kn(ph + Math.PI) + 0.03);
  o.lift = -0.012 * go + Math.abs(Math.cos(ph)) * 0.03 * Math.min(1, go);
  o.shift = o.meet = 0;
  o.lean = 0.02 + go * 0.05 + br * 0.008;
  o.twist = -sw * 0.2;
  o.roll = Math.sin(ph) * 0.03 * go + Math.sin(t * 0.8 + seed) * 0.012;
  set3(o.armL, -sw * 0.9 + br * 0.02, 0.1, 0.18 + go * 0.25);
  set3(o.armR, sw * 0.9 + br * 0.02, 0.1, 0.18 + go * 0.25);
  o.nod = i.headPitch + br * 0.015;
  o.look = clamp(i.headYaw, -i.neck - 0.1, i.neck + 0.1);
  o.tilt = Math.sin(t * 0.6 + seed * 2) * 0.04;

  switch (i.stance) {
    case 'old':
      o.lean += 0.42;
      o.nod -= 0.4;
      set2(o.legL, o.legL[0] + 0.12, o.legL[1] + 0.24);
      set2(o.legR, o.legR[0] + 0.12, o.legR[1] + 0.24);
      o.lift -= 0.025;
      set3(o.armR, 0.75, 0.12, 0.5 + Math.sin(t * 9 + seed) * 0.03);
      break;
    case 'angry':
      o.lean += 0.12;
      set3(o.armL, 0.15, 0.55, 1.75);
      set3(o.armR, 0.15, 0.55, 1.75);
      o.tilt += 0.08;
      break;
    case 'fight': {
      const b = Math.sin(t * 7 + seed) * 0.05;
      o.lean += 0.16;
      o.twist += 0.22;
      set3(o.armL, 1.25 + b, 0.12, 1.75);
      set3(o.armR, 1.0 - b, 0.18, 2.05);
      set2(o.legL, o.legL[0] + 0.28, o.legL[1] + 0.3);
      set2(o.legR, o.legR[0] - 0.12, o.legR[1] + 0.3);
      o.lift += -0.03 + Math.abs(b) * 0.4;
      break;
    }
    case 'creep':
      o.lean += 0.34;
      o.nod -= 0.3;
      o.tilt += 0.28 * Math.sin(t * 0.7 + seed);
      set3(o.armL, 0.95 + br * 0.12, 0.22, 0.75);
      set3(o.armR, 0.75 - br * 0.12, 0.26, 0.95);
      set2(o.legL, o.legL[0] + 0.2, o.legL[1] + 0.35);
      set2(o.legR, o.legR[0] + 0.12, o.legR[1] + 0.35);
      o.lift -= 0.045;
      break;
    case 'long':
      o.lean += 0.42;
      o.nod -= 0.28;
      o.tilt += 0.3 * Math.sin(t * 0.5 + seed);
      set3(o.armL, 0.55 + br * 0.08, 0.12, 0.3);
      set3(o.armR, 0.5 - br * 0.08, 0.12, 0.3);
      break;
    case 'float':
      o.lift = 0.1 + Math.sin(t * 1.7 + seed) * 0.05;
      o.lean = 0.12 + go * 0.18;
      set2(o.legL, -0.2, 0.3);
      set2(o.legR, -0.3, 0.4);
      set3(o.armL, 1.05 + br * 0.15, 0.25, 0.5);
      set3(o.armR, 1.05 - br * 0.15, 0.25, 0.5);
      break;
    case 'small':
      o.lean += 0.25;
      set3(o.armL, 2.5 + Math.sin(ph * 2) * 0.3, 0.4, 0.5);
      set3(o.armR, 2.5 - Math.sin(ph * 2) * 0.3, 0.4, 0.5);
      break;
    case 'carry':
      set3(o.armL, 0.75, 0.05, 1.15);
      set3(o.armR, 0.75, 0.05, 1.15);
      break;
    case 'frozen':
      o.roll = o.tilt = 0;
      o.tilt = 0.35;
      set3(o.armL, 1.4, 0.15, 0.35);
      set3(o.armR, 0.4, 0.2, 1.1);
      break;
    case 'normal':
      break;
  }

  if (i.talking && i.stance !== 'frozen') {
    const g = Math.sin(t * 5.3 + seed);
    mix3(o.armR, 0.75 + g * 0.28, 0.3, 1.35 + Math.sin(t * 7.1) * 0.25, 0.75);
    o.nod += Math.sin(t * 8.2) * 0.05;
    o.tilt += g * 0.05;
  }

  const a = i.act === 'none' ? 0 : clamp(i.actT / ACT_TIME[i.act], 0, 1);
  const up = smooth(0, 0.42, a);
  const hit = smooth(0.46, 0.58, a);
  const back = smooth(0.7, 1, a);
  switch (i.act) {
    case 'jab':
      o.twist += lerp(0, -0.55, up) * (1 - hit) + 0.75 * hit * (1 - back);
      mix3(o.armR, lerp(0.5, 1.62, hit), lerp(0.55, 0.02, hit), lerp(2.3, 0.05, hit), Math.min(up, 1 - back));
      o.lean += (hit * 0.28 - up * 0.1 * (1 - hit)) * (1 - back);
      // Broad shoulders turn the fist past its mark. Aim it back out.
      o.meet = -0.3 * hit * (1 - back);
      break;
    case 'hook':
      o.twist += (lerp(0, 0.85, up) * (1 - hit) - 0.85 * hit) * (1 - back);
      mix3(o.armL, 1.5, lerp(1.35, -0.35, hit), lerp(0.9, 0.55, hit), Math.min(up, 1 - back));
      o.lean += hit * 0.2 * (1 - back);
      break;
    case 'slam': {
      const k = Math.min(up, 1 - back);
      o.meet = hit * k;
      mix3(o.armL, lerp(2.9, 1.3, hit), 0.12, lerp(0.7, 0.15, hit), k);
      mix3(o.armR, lerp(2.9, 1.3, hit), 0.12, lerp(0.7, 0.15, hit), k);
      o.lean += (hit * 0.75 - up * 0.3 * (1 - hit)) * (1 - back);
      break;
    }
    case 'gut': {
      // Dips, then scoops up under the ribs.
      const k = Math.min(up, 1 - back);
      o.lean += lerp(0.25, 0.42, hit) * k;
      o.lift -= 0.1 * k * (1 - hit * 0.5);
      o.twist += (lerp(0, -0.7, up) * (1 - hit) + 0.6 * hit) * (1 - back);
      mix3(o.armR, lerp(-0.7, 1.75, hit), lerp(0.35, 0.3, hit), lerp(0.7, 0.3, hit), k);
      mix3(o.armL, 1.3, 0.15, 1.9, k);
      break;
    }
    case 'backhand':
      // The left arm coming back the way it went.
      o.twist += (lerp(0, -0.9, up) * (1 - hit) + 0.7 * hit) * (1 - back);
      mix3(o.armL, 1.55, lerp(-0.75, 0.35, hit), lerp(1.7, 0.12, hit), Math.min(up, 1 - back));
      o.lean += hit * 0.15 * (1 - back);
      break;
    case 'lunge': {
      // Coils right down, then leaves the ground with both hands out.
      const k = Math.min(up, 1 - back);
      o.lean += lerp(0.5, 0.45, hit) * k;
      o.nod -= 0.35 * k;
      o.lift += (-0.17 * (1 - hit) + 0.09 * Math.sin(clamp((a - 0.42) / 0.28, 0, 1) * Math.PI)) * k;
      mix3(o.armL, lerp(-0.6, 1.55, hit), lerp(0.5, 0.08, hit), lerp(0.9, 0.1, hit), k);
      mix3(o.armR, lerp(-0.6, 1.55, hit), lerp(0.5, 0.08, hit), lerp(0.9, 0.1, hit), k);
      set2(o.legL, lerp(o.legL[0], lerp(0.9, 0.7, hit), k), lerp(o.legL[1], lerp(1.3, 0.4, hit), k));
      set2(o.legR, lerp(o.legR[0], lerp(0.5, -0.6, hit), k), lerp(o.legR[1], lerp(1.2, 0.3, hit), k));
      break;
    }
    case 'guard': {
      const k = Math.min(smooth(0, 0.16, a), 1 - smooth(0.75, 1, a));
      mix3(o.armL, 1.75, -0.12, 2.15, k);
      mix3(o.armR, 1.75, -0.12, 2.15, k);
      o.lean += 0.1 * k;
      o.nod += 0.25 * k;
      break;
    }
    case 'sway': {
      const k = Math.sin(a * Math.PI);
      const s = seed % 2 < 1 ? 1 : -1;
      o.lean -= 0.42 * k;
      o.roll += 0.42 * s * k;
      o.tilt += 0.25 * s * k;
      break;
    }
    case 'throw':
      mix3(o.armR, lerp(2.7, 1.3, hit), 0.25, lerp(1.6, 0.1, hit), Math.min(up, 1 - back));
      o.twist += (lerp(0, -0.6, up) * (1 - hit) + 0.5 * hit) * (1 - back);
      break;
    case 'point':
      mix3(o.armR, 1.5 + Math.sin(t * 16) * 0.06, 0.02, 0.05, Math.min(smooth(0, 0.18, a), 1 - back));
      break;
    case 'reach':
      mix3(o.armR, 1.45, 0.05, 0.25, Math.sin(a * Math.PI));
      o.lean += Math.sin(a * Math.PI) * 0.18;
      break;
    case 'wave':
      mix3(o.armR, 2.7, 0.35 + Math.sin(t * 11) * 0.25, 0.5, Math.min(1, Math.sin(a * Math.PI) * 1.6));
      break;
    case 'shrug': {
      const k = Math.sin(a * Math.PI);
      mix3(o.armL, 0.4, 0.55, 1.7, k);
      mix3(o.armR, 0.4, 0.55, 1.7, k);
      o.tilt += k * 0.25;
      break;
    }
    case 'fist':
      mix3(o.armR, 2.1 + Math.sin(t * 19) * 0.22, 0.2, 1.4, Math.min(1, Math.sin(a * Math.PI) * 1.8));
      break;
    case 'twitch':
      o.tilt += Math.sin(t * 70) * 0.5;
      o.look += Math.sin(t * 53) * 0.7;
      o.roll += Math.sin(t * 61) * 0.12;
      break;
    case 'headspin':
      // The whole way round, slowly, without breaking eye contact for long.
      o.look = smooth(0.05, 0.95, a) * Math.PI * 2 + i.headYaw * (1 - smooth(0, 0.1, a));
      break;
    case 'vault':
      set2(o.legL, 1.5, 1.7);
      set2(o.legR, 1.1, 1.9);
      mix3(o.armL, 1.5, 0.3, 0.2, 1);
      mix3(o.armR, 1.5, 0.3, 0.2, 1);
      o.lean += 0.3;
      break;
    case 'none':
      break;
  }

  if (i.drunk > 0) {
    const k = i.drunk;
    const s = t + seed * 7;
    o.roll += (Math.sin(s * 1.7) * 0.17 + Math.sin(s * 3.1) * 0.07) * k;
    o.lean += (Math.sin(s * 1.25) * 0.17 + Math.sin(s * 2.6) * 0.06) * k;
    o.twist += Math.sin(s * 1.05) * 0.24 * k;
    o.tilt += Math.sin(s * 1.9) * 0.4 * k;
    o.nod += (0.12 + Math.sin(s * 1.45) * 0.25) * k;
    o.lift -= (0.03 + Math.abs(Math.sin(s * 1.7)) * 0.035) * k;
    // Knees that have given up on being told.
    set2(o.legL, o.legL[0] + 0.12 * k, o.legL[1] + (0.22 + Math.sin(s * 2.1) * 0.18) * k);
    set2(o.legR, o.legR[0] + 0.12 * k, o.legR[1] + (0.22 - Math.sin(s * 2.1) * 0.18) * k);
  }

  if (i.wobble > 0.02) {
    const k = i.wobble;
    o.roll += Math.sin(t * 5 + seed) * 0.32 * k;
    o.lean += Math.sin(t * 3.7) * 0.2 * k;
    o.tilt += Math.sin(t * 4.4) * 0.45 * k;
    mix3(o.armL, 0.5, 0.75, 0.5, k * 0.7);
    mix3(o.armR, 0.4, 0.75, 0.5, k * 0.7);
  }
  return o;
}
