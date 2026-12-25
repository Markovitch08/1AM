/** Every number that makes one night harder than another. Nothing else in the game asks which night it is. */
export interface Tuning {
  /** How long people will wait, as a multiple of their own patience. */
  patience: number;
  /** Extra customers who turn up in the middle of a fight. Scheduled ones also keep coming when this is above zero. */
  walkIns: number;
  /** Seconds between arrivals while something hostile is loose. */
  rush: [number, number];
  /** Odds that an impostor talks and looks like anyone else, so only the monitor, the scan gun or a twitch gives it away. */
  sly: number;
  /** How long monsters dither before coming over the counter, and between swings, as multiples of their own. */
  vault: number;
  cooldown: number;
  /** Seconds between one attacker's swing and the next one's. A crowd takes turns, so every blow can be seen coming. */
  turns: number;
  /** Odds that a swing is a fake with a real one behind it. */
  feint: number;
  /** How well monsters box, from 0 to 1. */
  brawl: number;
  /** How fast the thing on the cameras comes closer when nobody is watching it. */
  stalk: number;
  /** Extra members in every raid. */
  pack: number;
  /** Odds of a customer wanting one more thing than the script says. */
  extra: number;
  /** Share of the night's takings that goes missing while the player is out cold. */
  robbed: number;
  /** Damage taken, and how soon and how fast the player recovers. */
  dmg: number;
  healDelay: number;
  heal: number;
  /** Knockouts allowed before the shift is over. */
  downs: number;
}

export const LAST = 6;
const row = <T>(night: number, xs: readonly T[]) => xs[Math.max(0, Math.min(xs.length - 1, Math.round(night)))];

/** `night` counts from 0. The first night teaches; each one after adds one more thing. */
export function tuning(night: number, hard: boolean): Tuning {
  const n = Math.max(0, Math.min(LAST, night));
  const t: Tuning = {
    patience: 1.15 - n * 0.05,
    walkIns: row(n, [0, 1, 2, 2, 3, 3, 3]),
    rush: [9, 15],
    // The security monitor is explained on the fourth night. Before that it would be a coin toss.
    sly: row(n, [0, 0, 0, 0.6, 0.6, 0.75, 0.75]),
    vault: row(n, [1, 1, 0.8, 0.65, 0.55, 0.45, 0.4]),
    cooldown: row(n, [1, 0.95, 0.9, 0.86, 0.82, 0.78, 0.75]),
    feint: row(n, [0, 0, 0.12, 0.18, 0.24, 0.3, 0.3]),
    brawl: row(n, [0.3, 0.55, 0.68, 0.76, 0.84, 0.9, 0.95]),
    turns: 0.95,
    stalk: row(n, [0, 0, 0, 0.7, 0.9, 1.05, 1.2]),
    pack: 0,
    extra: 0,
    robbed: 0,
    dmg: 1,
    healDelay: 4,
    heal: 7,
    downs: 3,
  };
  if (!hard) return t;
  return {
    patience: t.patience * 0.7,
    walkIns: t.walkIns + 2,
    rush: [6, 10],
    sly: 1,
    vault: t.vault * 0.6,
    cooldown: t.cooldown * 0.8,
    feint: t.feint + 0.15,
    brawl: Math.min(1, t.brawl + 0.3),
    turns: 0.75,
    stalk: t.stalk * 1.5,
    pack: 1,
    extra: row(n, [0.15, 0.3, 0.4, 0.5, 0.5, 0.6, 0.6]),
    robbed: 0.25,
    dmg: 1.35,
    healDelay: 7,
    heal: 4,
    downs: 2,
  };
}
