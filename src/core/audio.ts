import * as THREE from 'three';
import { clamp, pick, rand, type V3 } from './util';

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
  loop(key: string, p: V3, make: 'sizzle' | 'hum' | 'microwave', level: number) {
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
        for (const [fr, v] of make === 'hum' ? [[60, 0.5], [120, 0.3], [181, 0.09]] : [[118, 0.5], [236, 0.4], [354, 0.2]]) {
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
  private ambience() {
    this.loop('fridge', { x: -5, y: 1, z: -2.4 }, 'hum', 0.16);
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

  // ---- The radio. Elevator bossa that sags and sours as `creep` goes up. ----
  private beat = 0;
  private nextBeat = 0;
  private radioNode: PannerNode | null = null;
  music(p: V3, on: boolean, creep: number) {
    if (!this.ready) return;
    this.wind.gain.setTargetAtTime(0.015 + creep * 0.07, this.ac.currentTime, 1);
    if (!on) {
      this.nextBeat = 0;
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
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    while (this.nextBeat < now + 0.12) {
      this.step(this.nextBeat - now, creep);
      this.nextBeat += 0.215 * (1 + creep * 0.75);
      this.beat++;
    }
  }
  private step(delay: number, creep: number) {
    const chords = [
      [0, 4, 7, 11],
      [9, 12, 16, 19],
      [2, 5, 9, 12],
      [7, 11, 14, 17],
    ];
    const b = this.beat % 32;
    const ch = chords[Math.floor(b / 8)];
    const k = 1 - creep * 0.34;
    const f = (semi: number) => 220 * k * 2 ** ((semi + (creep > 0.4 ? rand(-0.35, 0.35) : 0)) / 12);
    const d = this.radioNode!;
    if ([0, 3, 6].includes(b % 8)) for (const s of ch) this.tone(d, 'triangle', f(s), f(s) * (1 - creep * 0.06), 0.26 + creep * 0.3, 0.055, delay);
    if (b % 4 === 0) this.tone(d, 'sine', f(ch[0] - 12), f(ch[0] - 12), 0.35, 0.16, delay);
    const tune = [11, -1, 7, 9, -1, 7, 4, -1, 16, -1, 14, 12, -1, 9, -1, 7, 9, -1, 12, -1, 14, 12, 9, -1, 11, 14, -1, 11, 7, -1, -1, -1];
    if (tune[b] >= 0 && creep < 0.9) this.tone(d, 'square', f(tune[b] + 12), f(tune[b] + 12) * (1 - creep * 0.12), 0.2, 0.03, delay);
    this.hiss(d, 'highpass', 6500, 6000, 1, 0.03, b % 2 ? 0.05 : 0.09, delay);
  }
}
