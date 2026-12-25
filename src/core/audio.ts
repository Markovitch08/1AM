import * as THREE from 'three';
import { Playlist, readAt, songSteps, type Mood, type Track } from './tracks';
import { chance, clamp, pick, rand, type V3 } from './util';

/** Every sound is synthesised at runtime: no audio files to download, and all of it can be bent when things go wrong. */
export class Sfx {
  ac!: AudioContext;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private ready = false;
  private last = new Map<string, number>();
  private loops = new Map<string, { gain: GainNode; pan: PannerNode }>();
  volume = 0.8;

  start() {
    if (this.ready) {
      void this.ac.resume();
      return;
    }
    this.ac = new AudioContext();
    const comp = this.ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    this.out = this.ac.createGain();
    this.out.gain.value = this.volume;
    this.out.connect(comp).connect(this.ac.destination);
    this.noise = this.ac.createBuffer(1, this.ac.sampleRate * 2, this.ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true;
    this.ambience();
    void this.ac.resume();
  }

  /** Everything goes quiet until `start` is called again. */
  sleep() {
    if (this.ready) void this.ac.suspend();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ready) this.out.gain.setTargetAtTime(v, this.ac.currentTime, 0.05);
  }

  private _p = new THREE.Vector3();
  private _f = new THREE.Vector3();
  listen(cam: THREE.Object3D) {
    if (!this.ready) return;
    const l = this.ac.listener;
    cam.getWorldPosition(this._p);
    cam.getWorldDirection(this._f);
    if (l.positionX) {
      l.positionX.value = this._p.x;
      l.positionY.value = this._p.y;
      l.positionZ.value = this._p.z;
      l.forwardX.value = this._f.x;
      l.forwardY.value = this._f.y;
      l.forwardZ.value = this._f.z;
    } else {
      l.setPosition(this._p.x, this._p.y, this._p.z);
      l.setOrientation(this._f.x, this._f.y, this._f.z, 0, 1, 0);
    }
  }

  private panner(p: V3) {
    const n = this.ac.createPanner();
    n.panningModel = 'equalpower';
    n.refDistance = 1.2;
    n.rolloffFactor = 1.1;
    n.positionX.value = p.x;
    n.positionY.value = p.y;
    n.positionZ.value = p.z;
    n.connect(this.out);
    return n;
  }

  /** Rate-limits a sound so a collapsing shelf does not machine-gun the mixer. */
  private gate(key: string, gap: number) {
    if (!this.ready) return true;
    const now = this.ac.currentTime;
    if (now - (this.last.get(key) ?? -9) < gap) return true;
    this.last.set(key, now);
    return false;
  }

  private tone(dst: AudioNode, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const t = this.ac.currentTime + delay;
    const o = this.ac.createOscillator();
    const v = this.ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    v.gain.value = 0;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.linearRampToValueAtTime(vol, t + 0.004);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v).connect(dst);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dst: AudioNode, type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, delay = 0) {
    const t = this.ac.currentTime + delay;
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    const f = this.ac.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const v = this.ac.createGain();
    // Silent until then, or the first sample gets through at full volume and clicks.
    v.gain.value = 0;
    v.gain.setValueAtTime(vol, t);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(v).connect(dst);
    s.start(t, Math.random());
    s.stop(t + dur + 0.02);
  }

  punch(p: V3, power: number) {
    if (this.gate('punch', 0.03)) return;
    const n = this.panner(p);
    const k = clamp(power, 0.2, 1.4);
    this.tone(n, 'sine', 190 + rand(40), 42, 0.2, 0.95 * k);
    this.hiss(n, 'lowpass', 2600, 260, 0.7, 0.09 + 0.05 * k, 0.7 * k);
    if (k > 0.8) this.hiss(n, 'bandpass', 900, 200, 1, 0.22, 0.5);
  }
  whoosh(p: V3, k: number) {
    if (this.gate('whoosh', 0.12)) return;
    this.hiss(this.panner(p), 'bandpass', 500, 1500, 1.6, 0.15, 0.16 * k);
  }
  clack(p: V3, speed: number, heavy = false) {
    if (this.gate('clack', 0.035)) return;
    const v = clamp(speed / 9, 0.02, 0.5);
    const n = this.panner(p);
    if (heavy) this.tone(n, 'triangle', 120, 45, 0.2, v * 1.4);
    this.hiss(n, 'bandpass', heavy ? 420 : rand(900, 2300), 300, 2, heavy ? 0.16 : 0.06, v);
  }
  metal(p: V3, k = 0.5) {
    if (this.gate('metal', 0.08)) return;
    const n = this.panner(p);
    const f = rand(480, 620);
    for (const m of [1, 2.76, 5.4]) this.tone(n, 'sine', f * m, f * m * 0.99, 0.5 / m + 0.12, (k * 0.32) / m);
    this.hiss(n, 'highpass', 3000, 3000, 1, 0.04, k * 0.4);
  }
  crash(p: V3) {
    if (this.gate('crash', 0.12)) return;
    const n = this.panner(p);
    this.tone(n, 'sine', 95, 30, 0.5, 1);
    this.hiss(n, 'lowpass', 1500, 120, 0.6, 0.55, 0.9);
    for (let i = 0; i < 7; i++) this.hiss(n, 'bandpass', rand(400, 1800), 250, 3, 0.09, 0.35, 0.05 + rand(0.5));
  }
  glass(p: V3) {
    if (this.gate('glass', 0.1)) return;
    const n = this.panner(p);
    this.hiss(n, 'highpass', 2800, 5200, 0.8, 0.4, 0.65);
    for (let i = 0; i < 12; i++) {
      const f = rand(2200, 6800);
      this.tone(n, 'sine', f, f * 0.96, rand(0.08, 0.3), 0.13, rand(0.45));
    }
  }
  boom(p: V3) {
    if (this.gate('boom', 0.1)) return;
    const n = this.panner(p);
    this.tone(n, 'sine', 130, 22, 0.9, 1.3);
    this.hiss(n, 'lowpass', 3500, 70, 0.4, 0.9, 1.2);
  }
  beep(p: V3, good = true) {
    if (this.gate('beep', 0.05)) return;
    const n = this.panner(p);
    if (good) this.tone(n, 'square', 1960, 1960, 0.09, 0.16);
    else {
      this.tone(n, 'square', 220, 200, 0.16, 0.2);
      this.tone(n, 'square', 165, 150, 0.25, 0.2, 0.17);
    }
  }
  bell(p: V3) {
    if (this.gate('bell', 0.12)) return;
    const n = this.panner(p);
    for (const [m, d] of [[1, 1.4], [2.41, 0.8], [3.9, 0.4]]) this.tone(n, 'sine', 1720 * m, 1715 * m, d, 0.24 / m);
  }
  chime(p: V3, creep = 0) {
    if (this.gate('chime', 0.4)) return;
    const n = this.panner(p);
    const k = 1 - creep * 0.42;
    this.tone(n, 'triangle', 660 * k, 655 * k * (1 - creep * 0.1), 0.5, 0.35);
    this.tone(n, 'triangle', 523 * k, 519 * k * (1 - creep * 0.25), 0.9 + creep, 0.35, 0.26);
  }
  cash(p: V3) {
    const n = this.ready ? this.panner(p) : null;
    if (!n) return;
    this.hiss(n, 'bandpass', 2400, 900, 2, 0.08, 0.4);
    for (let i = 0; i < 3; i++) this.tone(n, 'sine', 2100 + i * 520, 2080 + i * 520, 0.5, 0.15, 0.07 + i * 0.05);
  }
  click(p: V3) {
    if (this.gate('click', 0.05)) return;
    const n = this.panner(p);
    this.hiss(n, 'bandpass', 1900, 1200, 4, 0.035, 0.6);
    this.tone(n, 'square', 340, 180, 0.04, 0.12);
  }
  pop(p: V3) {
    if (this.gate('pop', 0.04)) return;
    this.tone(this.panner(p), 'sine', 320, 1100, 0.08, 0.4);
  }
  squirt(p: V3) {
    if (this.gate('squirt', 0.09)) return;
    this.hiss(this.panner(p), 'bandpass', rand(500, 900), rand(250, 400), 5, 0.12, 0.5);
  }
  splat(p: V3) {
    if (this.gate('splat', 0.05)) return;
    const n = this.panner(p);
    this.hiss(n, 'lowpass', 1300, 200, 3, 0.2, 0.8);
    this.tone(n, 'sine', 240, 60, 0.13, 0.4);
  }
  spray(p: V3) {
    if (this.gate('spray', 0.07)) return;
    this.hiss(this.panner(p), 'highpass', 1800, 1200, 0.5, 0.13, 0.4);
  }
  growl(p: V3, pitch = 1) {
    if (this.gate('growl', 0.3)) return;
    const n = this.panner(p);
    const f = this.ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 620;
    f.connect(n);
    for (let i = 0; i < 9; i++) this.tone(f, 'sawtooth', rand(58, 92) * pitch, rand(38, 60) * pitch, 0.16, 0.42, i * 0.075);
    this.hiss(n, 'bandpass', 420 * pitch, 180, 2, 0.8, 0.35);
  }
  wail(p: V3) {
    if (this.gate('wail', 0.8)) return;
    const n = this.panner(p);
    this.tone(n, 'sine', 420, 880, 0.7, 0.22);
    this.tone(n, 'sine', 880, 310, 1.2, 0.22, 0.6);
    this.tone(n, 'triangle', 427, 890, 0.7, 0.1, 0.03);
  }
  /** Low dread hit for reveals and the 1:00 AM moment. */
  sting() {
    if (this.gate('sting', 1)) return;
    for (const f of [55, 58.3, 77.8, 110.9]) this.tone(this.out, 'sawtooth', f, f * 0.94, 2.4, 0.11);
    this.hiss(this.out, 'bandpass', 160, 2600, 3, 1.1, 0.12);
  }
  buzz(p: V3) {
    if (this.gate('buzz', 0.12)) return;
    this.tone(this.panner(p), 'sawtooth', 120, 118, 0.09, 0.13);
  }
  jingle(good: boolean) {
    if (!this.ready) return;
    const seq = good ? [523, 659, 784, 1047] : [392, 370, 349, 262];
    seq.forEach((f, i) => this.tone(this.out, 'square', f, f, 0.2, 0.09, i * 0.13));
  }
  ring(p: V3) {
    if (this.gate('ring', 1.4)) return;
    const n = this.panner(p);
    for (let i = 0; i < 16; i++) this.tone(n, 'square', i % 2 ? 1250 : 1000, i % 2 ? 1250 : 1000, 0.05, 0.12, i * 0.05);
  }

  /** Gibberish speech: one blip per syllable, pitched per character. Returns its length in seconds. */
  babble(p: V3, words: string, pitch: number, mood: 'calm' | 'angry' | 'wrong' = 'calm'): number {
    const syl = clamp(Math.round(words.length / 3.4), 2, 26);
    const gap = mood === 'angry' ? 0.085 : mood === 'wrong' ? 0.15 : 0.105;
    if (!this.ready) return syl * gap;
    const n = this.panner(p);
    const f = this.ac.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = mood === 'wrong' ? 5 : 2.2;
    f.connect(n);
    for (let i = 0; i < syl; i++) {
      const t = i * gap;
      f.frequency.setValueAtTime(pick([500, 750, 1000, 1500, 1900]) * (0.8 + pitch * 0.25), this.ac.currentTime + t);
      const base = 128 * pitch * (words.endsWith('?') && i > syl - 3 ? 1.35 : 1) * rand(0.88, 1.14);
      this.tone(f, mood === 'angry' ? 'sawtooth' : 'square', base, base * (mood === 'wrong' ? 0.6 : rand(0.85, 1.1)), gap * 0.92, mood === 'angry' ? 1 : 0.72, t);
      if (mood === 'wrong') this.tone(f, 'sawtooth', base * 0.51, base * 0.4, gap, 0.8, t);
    }
    return syl * gap;
  }

  /** Continuous noise source (sizzle, hum) whose level is set each frame. */
  loop(key: string, p: V3, make: 'sizzle' | 'hum' | 'microwave' | 'tube', level: number) {
    if (!this.ready) return;
    let l = this.loops.get(key);
    if (!l) {
      if (level <= 0) return;
      const pan = this.panner(p);
      const gain = this.ac.createGain();
      gain.gain.value = 0;
      gain.connect(pan);
      if (make === 'sizzle') {
        const s = this.ac.createBufferSource();
        s.buffer = this.noise;
        s.loop = true;
        const f = this.ac.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = 3400;
        s.connect(f).connect(gain);
        s.start();
      } else {
        for (const [fr, v] of make === 'hum' ? [[60, 0.5], [120, 0.3], [181, 0.09]] : make === 'tube' ? [[240 + p.x * 0.4, 0.5], [480 + p.x, 0.22], [961, 0.06]] : [[118, 0.5], [236, 0.4], [354, 0.2]]) {
          const o = this.ac.createOscillator();
          const v2 = this.ac.createGain();
          o.type = 'triangle';
          o.frequency.value = fr;
          v2.gain.value = v;
          o.connect(v2).connect(gain);
          o.start();
        }
      }
      l = { gain, pan };
      this.loops.set(key, l);
    }
    l.gain.gain.setTargetAtTime(level, this.ac.currentTime, 0.08);
  }

  private wind!: GainNode;
  private rumble!: GainNode;
  private nextOdd = 5;
  private nextCycle = 14;
  private cooling = true;
  private ambience() {
    this.loop('fridge', { x: -5, y: 1, z: -2.4 }, 'hum', 0.16);
    // Strip lights, one either side, never quite in tune with each other.
    this.loop('lampL', { x: -3.2, y: 2.9, z: 0.4 }, 'tube', 0.035);
    this.loop('lampR', { x: 3.2, y: 2.9, z: 0.4 }, 'tube', 0.03);
    // The motorway, somewhere past the houses.
    const road = this.ac.createBufferSource();
    road.buffer = this.noise;
    road.loop = true;
    road.playbackRate.value = 0.4;
    const low = this.ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 130;
    this.rumble = this.ac.createGain();
    this.rumble.gain.value = 0.07;
    road.connect(low).connect(this.rumble).connect(this.out);
    road.start();
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = this.ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 240;
    f.Q.value = 1.4;
    this.wind = this.ac.createGain();
    this.wind.gain.value = 0.015;
    s.connect(f).connect(this.wind).connect(this.out);
    s.start();
  }

  /** The noises a shop makes when there is nobody in it. After one o'clock there is somebody in it. */
  ambient(dt: number, creep: number) {
    if (!this.ready) return;
    if ((this.nextCycle -= dt) <= 0) {
      // The fridge motor cuts out, and you only notice it was on because it has stopped.
      this.cooling = !this.cooling;
      this.nextCycle = this.cooling ? rand(22, 40) : rand(9, 16);
      const f = { x: -5, y: 0.6, z: -2.4 };
      this.loop('fridge', f, 'hum', this.cooling ? 0.16 : 0.03);
      const n = this.panner(f);
      this.tone(n, 'triangle', 95, 38, 0.3, 0.3);
      for (let i = 1; i < 4; i++) this.tone(n, 'triangle', 80, 45, 0.09, 0.16 / i, i * 0.11);
    }
    if ((this.nextOdd -= dt) > 0) return;
    this.nextOdd = creep ? rand(3.5, 8) : rand(5, 12);
    pick(creep && chance(0.65) ? this.wrongNoises : this.shopNoises)();
  }
  private away = (r = 8): V3 => ({ x: rand(-r, r), y: 1, z: rand(-16, -9) });
  private shopNoises = [
    // A car goes by and does not stop.
    () => {
      const side = chance(0.5) ? 1 : -1;
      const n = this.panner({ x: -11 * side, y: 0.5, z: -13 });
      const t = this.ac.currentTime;
      n.positionX.setValueAtTime(-11 * side, t);
      n.positionX.linearRampToValueAtTime(11 * side, t + 3.4);
      this.swell(n, 'lowpass', 420, 3.4, 1.6);
      this.swell(n, 'bandpass', 1400, 3, 0.3);
    },
    // Dog, two gardens over.
    () => {
      const n = this.panner(this.away());
      const k = 2 + Math.floor(rand(0, 3));
      for (let i = 0; i < k; i++) {
        this.tone(n, 'sawtooth', 420, 210, 0.13, 0.5, i * 0.36);
        this.hiss(n, 'bandpass', 900, 500, 2, 0.12, 0.5, i * 0.36);
      }
    },
    // Siren going to somewhere more important.
    () => {
      const n = this.panner({ x: rand(-9, 9), y: 2, z: -17 });
      for (let i = 0; i < 5; i++) {
        this.tone(n, 'triangle', 620, 910, 0.5, 0.3, i);
        this.tone(n, 'triangle', 910, 620, 0.5, 0.3, i + 0.5);
      }
    },
    // Pipes.
    () => {
      const n = this.panner({ x: rand(-4, 4), y: 2.9, z: 3.5 });
      let at = 0;
      for (let i = 0; i < 4; i++) this.tone(n, 'triangle', rand(300, 420), 180, 0.12, 0.28, (at += rand(0.1, 0.34)));
    },
    // The roof settles.
    () => {
      const n = this.panner({ x: rand(-4, 4), y: 3, z: rand(-4, 2) });
      this.tone(n, 'sawtooth', 88, 132, 0.55, 0.12);
      this.hiss(n, 'bandpass', 500, 800, 9, 0.5, 0.4);
    },
    // Ice drops in the freezer.
    () => {
      const n = this.panner({ x: 5, y: 0.6, z: -3.7 });
      for (let i = 0; i < 6; i++) this.hiss(n, 'bandpass', rand(1500, 3200), 900, 5, 0.05, 0.4, rand(0, 0.35));
    },
    // The front doors move in the wind.
    () => {
      const n = this.panner({ x: 0, y: 1.2, z: -5 });
      for (let i = 0; i < 5; i++) this.hiss(n, 'bandpass', 700, 380, 3, 0.05, 0.4, i * 0.09);
      this.swell(n, 'bandpass', 300, 2.2, 0.5);
    },
    // A tap that nobody has ever found.
    () => {
      const n = this.panner({ x: 3.4, y: 0.6, z: 3.6 });
      for (let i = 0; i < 5; i++) this.tone(n, 'sine', 1250, 560, 0.05, 0.22, i * 0.62);
    },
  ];
  private wrongNoises = [
    // Footsteps along the next aisle. There is nobody in the next aisle.
    () => {
      const z = rand(-3, -1);
      const x0 = rand(-4, 4);
      for (let i = 0; i < 6; i++) {
        const n = this.panner({ x: x0 + i * 0.35, y: 0, z });
        this.tone(n, 'triangle', 100, 48, 0.1, 0.45, i * 0.47);
        this.hiss(n, 'lowpass', 900, 300, 1, 0.07, 0.25, i * 0.47);
      }
    },
    // Whispering, close, from the side you are not facing.
    () => {
      const f = this._f;
      const s = chance(0.5) ? 1 : -1;
      const n = this.panner({ x: this._p.x - f.x * 0.8 - f.z * s, y: this._p.y, z: this._p.z - f.z * 0.8 + f.x * s });
      let at = 0;
      for (let i = 0; i < 9; i++) this.hiss(n, 'bandpass', rand(1500, 3600), rand(1200, 3000), 4, rand(0.08, 0.2), 0.16, (at += rand(0.09, 0.2)));
    },
    // Something heavy being dragged across the roof.
    () => {
      const n = this.panner({ x: rand(-3, 3), y: 3.2, z: rand(-3, 2) });
      this.swell(n, 'bandpass', 210, 2.6, 1.6);
      this.tone(n, 'sawtooth', 52, 38, 2.2, 0.16);
    },
    // Breathing.
    () => {
      const n = this.panner({ x: rand(-4, 4), y: 1.7, z: rand(-3, 0) });
      this.swell(n, 'bandpass', 700, 1.3, 0.35);
      this.swell(n, 'bandpass', 430, 1.7, 0.4, 1.5);
    },
    // A chair, in the stockroom.
    () => {
      const n = this.panner({ x: 4, y: 0.4, z: 4.6 });
      this.tone(n, 'sawtooth', 240, 330, 0.5, 0.16);
      this.tone(n, 'triangle', 90, 40, 0.2, 0.5, 0.75);
    },
    // Three notes of something from childhood.
    () => {
      const n = this.panner({ x: rand(-5, 5), y: 1, z: rand(-4, -1) });
      [988, 784, 830].forEach((f, i) => this.tone(n, 'sine', f, f * 0.985, 0.9, 0.12, i * 0.55));
    },
  ];
  /** Noise that comes up and goes away again. */
  private swell(dst: AudioNode, type: BiquadFilterType, f0: number, dur: number, vol: number, delay = 0) {
    const t = this.ac.currentTime + delay;
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = this.ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = f0;
    const v = this.ac.createGain();
    v.gain.value = 0;
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(vol, t + dur * 0.45);
    v.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(f).connect(v).connect(dst);
    s.start(t);
    s.stop(t + dur + 0.02);
  }
  /** The thing on the cameras has moved. Louder the closer it has got. */
  footfall(p: V3, near: number) {
    if (this.gate('footfall', 0.5)) return;
    const n = this.panner(p);
    const v = 0.5 + near * 1.6;
    for (const d of [0, 0.42]) {
      this.tone(n, 'triangle', 74, 34, 0.26, v, d);
      this.hiss(n, 'lowpass', 700, 180, 1, 0.16, v * 0.5, d);
    }
  }

  // ---- The radio. Everything on it sags and sours as `creep` goes up. ----
  private list = new Playlist();
  private at = 0;
  private nextStep = 0;
  private mood: Mood = 'shop';
  private bend = 0;
  private radioNode: PannerNode | null = null;
  get playing() {
    return this.list.now;
  }
  /** Turns the dial. */
  skip(): Track {
    this.at = 0;
    if (this.radioNode) for (let i = 0; i < 3; i++) this.hiss(this.radioNode, 'bandpass', rand(900, 2600), rand(600, 3400), 2, 0.12, 0.22, i * 0.09);
    this.nextStep = this.ready ? this.ac.currentTime + 0.3 : 0;
    // After one o'clock the usual stations still come in, just not well.
    return this.list.next(this.mood === 'shop' && this.bend > 0.4 && chance(0.4) ? 'hour' : this.mood);
  }
  music(p: V3, on: boolean, creep: number, mood: Mood) {
    this.bend = creep;
    if (!this.list.now || mood !== this.mood) {
      this.mood = mood;
      this.skip();
    }
    if (!this.ready) return;
    this.wind.gain.setTargetAtTime(0.015 + creep * 0.07, this.ac.currentTime, 1);
    if (!on) {
      this.nextStep = 0;
      return;
    }
    if (!this.radioNode) {
      this.radioNode = this.panner(p);
      this.radioNode.refDistance = 0.8;
    }
    this.radioNode.positionX.value = p.x;
    this.radioNode.positionY.value = p.y;
    this.radioNode.positionZ.value = p.z;
    const now = this.ac.currentTime;
    if (this.nextStep < now) this.nextStep = now + 0.05;
    while (this.nextStep < now + 0.12) {
      const t = this.list.now!;
      // Fights keep their pulse, whatever the time is.
      const sag = mood === 'shop' ? creep : creep * 0.15;
      this.step(this.radioNode, t, this.at, this.nextStep - now, sag);
      this.nextStep += t.step * (1 + sag * 0.75);
      if (++this.at >= songSteps(t)) this.skip();
    }
  }
  private step(d: AudioNode, t: Track, at: number, delay: number, creep: number) {
    const { n, chord, lead } = readAt(t, at);
    if (n % 2) delay += t.step * t.swing;
    const v = t.vol;
    const k = 1 - creep * 0.34;
    const f = (semi: number) => t.key * k * 2 ** ((semi + (creep > 0.4 ? rand(-0.35, 0.35) : 0)) / 12);
    const buzz = (o: OscillatorType) => (o === 'sawtooth' || o === 'square' ? 0.45 : 1);
    if (t.stab[n] === 'x') for (const s of chord.notes) this.tone(d, t.voices.chord, f(s), f(s) * (1 - creep * 0.06), t.ring + creep * 0.3, 0.055 * buzz(t.voices.chord) * v, delay);
    const b = t.bass[n];
    if (b !== '.') {
      const s = chord.root - 12 + (b === 'f' ? 7 : b === 'o' ? 12 : 0);
      this.tone(d, t.voices.bass, f(s), f(s), Math.max(0.12, Math.min(0.35, t.step * 1.9)), 0.16 * buzz(t.voices.bass) * v, delay);
    }
    if (lead !== null && creep < 0.9) this.tone(d, t.voices.lead, f(lead + 12), f(lead + 12) * (1 - creep * 0.12), t.mood === 'hour' ? 0.9 : 0.2, 0.03 * t.leadVol * v, delay);
    else if (lead !== null && t.mood === 'hour') this.tone(d, 'sine', f(lead + 12), f(lead + 12) * 0.97, 1.1, 0.07 * v, delay);
    if (t.kick[n] === 'x') this.tone(d, 'sine', 130 * k, 45 * k, 0.13, 0.2 * v, delay);
    if (t.snare[n] === 'x') this.hiss(d, 'bandpass', 1900 * k, 1300 * k, 0.8, 0.11, 0.13 * v, delay);
    if (t.hat[n] === 'x') this.hiss(d, 'highpass', 6500, 6000, 1, 0.03, (n % 2 ? 0.05 : 0.09) * v, delay);
  }
}
