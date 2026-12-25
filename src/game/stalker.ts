/** Which camera it is standing in front of: the car park or the stockroom. */
export type Haunt = 1 | 2;
/** `step`: it moved closer. `gone`: stared off the premises. `in`: nobody was watching. */
export type Move = 'step' | 'gone' | 'in';

/** Seconds it takes to get all the way in, left alone, and to be stared all the way back out. */
export const CREEP = 48;
export const STARE = 4;
/** How many places it can be seen standing. */
export const STAGES = 4;

/** Something that only comes closer while nobody is looking at it. It is only ever seen on the monitor. */
export class Stalker {
  /** Where it is, or null while it is elsewhere. */
  at: Haunt | null = null;
  /** 0 on the horizon, 1 at the door. */
  near = 0;
  private rest = 20;
  constructor(private readonly rnd: () => number = Math.random) {}

  /** `rate` is how pushy it is tonight, 0 for not at all. `full` means there is no room for it inside yet. */
  update(dt: number, rate: number, watched: Haunt | 0, full = false): Move | null {
    if (rate <= 0) return null;
    if (this.at === null) {
      this.rest -= dt * rate;
      if (this.rest > 0) return null;
      this.at = this.rnd() < 0.5 ? 1 : 2;
      this.near = 0;
      return 'step';
    }
    const before = this.stage;
    if (watched === this.at) {
      this.near -= dt / STARE;
      if (this.near > 0) return null;
      this.leave();
      return 'gone';
    }
    this.near += (dt * rate) / CREEP;
    if (this.near >= 1) {
      if (full) this.near = 0.99;
      else {
        this.leave();
        return 'in';
      }
    }
    return this.stage > before ? 'step' : null;
  }
  get stage() {
    return Math.min(STAGES - 1, Math.floor(this.near * STAGES));
  }
  private leave() {
    this.at = null;
    this.near = 0;
    this.rest = 26 + this.rnd() * 20;
  }
  reset(rest = 20) {
    this.at = null;
    this.near = 0;
    this.rest = rest;
  }
}
