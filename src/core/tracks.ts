/** What is on the radio. Notes are semitones above C, `.` is a rest, and every pattern string is one bar long. */
export type Mood = 'shop' | 'fight' | 'boss' | 'hour';
export interface Chord {
  root: number;
  notes: number[];
}
export interface Section {
  chords: Chord[];
  /** One entry per step, or per second step. Null rests. */
  lead: (number | null)[];
}
export interface Track {
  name: string;
  mood: Mood;
  /** Seconds per step, how late every other step falls, and steps per bar. */
  step: number;
  swing: number;
  bar: number;
  /** Frequency of the C everything is counted from. */
  key: number;
  kick: string;
  snare: string;
  hat: string;
  /** Chords, and how long they ring. */
  stab: string;
  ring: number;
  /** r root, f fifth, o octave. */
  bass: string;
  voices: { chord: OscillatorType; bass: OscillatorType; lead: OscillatorType };
  leadVol: number;
  /** Evens out how loud the songs are next to each other. */
  vol: number;
  sections: Section[];
  /** Sections in the order they are played. Then the song is over. */
  order: number[];
}

const KIND: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
const NOTE: Record<string, number> = { C: 0, D: 2, Eb: 3, E: 4, F: 5, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const chord = (s: string): Chord => {
  const [, n, k] = /^([A-G]b?)(.*)$/.exec(s)!;
  return { root: NOTE[n], notes: KIND[k].map((x) => x + NOTE[n]) };
};
/** `part('Am F', '9 . 12 . | 5 . 9 .')`. Bar lines are only there to be read. */
const part = (chords: string, lead: string): Section => ({
  chords: chords.split(' ').map(chord),
  lead: lead.split(/[\s|]+/).filter(Boolean).map((x) => (x === '.' ? null : Number(x))),
});

export const TRACKS: Track[] = [
  {
    // Elevator bossa.
    name: 'AISLE FIVE', mood: 'shop', step: 0.215, swing: 0, bar: 8, key: 220,
    kick: '........', snare: '........', hat: 'xxxxxxxx', stab: 'x..x..x.', ring: 0.26, bass: 'r...r...',
    voices: { chord: 'triangle', bass: 'sine', lead: 'square' }, leadVol: 1, vol: 1.12,
    sections: [
      part('Cmaj7 Am7 Dm7 G7', '11 . 7 9 . 7 4 . | 16 . 14 12 . 9 . 7 | 9 . 12 . 14 12 9 . | 11 14 . 11 7 . . .'),
      part('Fmaj7 Em7 Dm7 G7', '9 . 12 9 . 5 . . | 7 . 11 7 . 4 . . | 5 . 9 5 . 2 . 5 | 7 . 11 . 14 . 11 .'),
    ],
    order: [0, 0, 1, 0, 1, 0],
  },
  {
    // Sleepy, behind the beat.
    name: 'SLUSHIE DREAMS', mood: 'shop', step: 0.19, swing: 0.3, bar: 16, key: 196,
    kick: 'x..x..x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', stab: 'x.....x.........', ring: 0.7, bass: 'r.....r...f.....',
    voices: { chord: 'triangle', bass: 'sine', lead: 'sine' }, leadVol: 1.9, vol: 0.9,
    sections: [
      part('Fmaj7 Em7 Dm7 Cmaj7', '9 . . 7 . 4 . . | 7 . . 4 . 2 . . | 5 . 4 . 2 . 0 . | . . 4 . 7 . . .'),
      part('Am7 Dm7 G7 Cmaj7', '12 . 11 . 9 . 7 . | 9 . 5 . . . 4 . | 7 . 9 . 11 . 7 . | 4 . . . . . . .'),
    ],
    order: [0, 0, 1, 0],
  },
  {
    // Sunglasses indoors.
    name: 'NEON OPEN SIGN', mood: 'shop', step: 0.127, swing: 0, bar: 16, key: 220,
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', stab: 'x...............', ring: 1.7, bass: 'r.r.r.r.r.r.o.o.',
    voices: { chord: 'sawtooth', bass: 'sawtooth', lead: 'square' }, leadVol: 0.9, vol: 1.12,
    sections: [
      part('Am F C G', '12 . . 9 . . 4 . | 9 . . 5 . . 9 . | 7 . . 4 . 7 . . | 11 . 7 . 2 . . .'),
      part('F G Am Am', '9 . 12 . 9 . 5 . | 11 . 14 . 11 . 7 . | 12 . . . 16 . . . | 14 . 12 . 9 . . .'),
    ],
    order: [0, 0, 1, 1, 0, 0, 1],
  },
  {
    // Boom, chick.
    name: 'LAST TRUCK STOP', mood: 'shop', step: 0.142, swing: 0.2, bar: 16, key: 196,
    kick: 'x.......x.......', snare: '....x.......x...', hat: '......x.......x.', stab: '....x.......x...', ring: 0.12, bass: 'r.......f.......',
    voices: { chord: 'triangle', bass: 'triangle', lead: 'triangle' }, leadVol: 2.2, vol: 1.25,
    sections: [
      part('C F C G', '4 . 7 . 9 7 4 . | 9 . 12 . 9 7 5 . | 4 2 0 . 4 . 7 . | 2 . 4 . 2 . -1 .'),
      part('F C D7 G', '9 . 9 . 12 . 9 . | 7 . 4 . 0 . 4 . | 6 . 9 . 6 . 2 . | 7 . . . 5 4 2 .'),
    ],
    order: [0, 0, 1, 0, 1, 0],
  },
  {
    // Your call is important to us.
    name: 'PLEASE HOLD', mood: 'shop', step: 0.2, swing: 0, bar: 6, key: 262,
    kick: '......', snare: '......', hat: 'x.x.x.', stab: '..x.x.', ring: 0.22, bass: 'r.....',
    voices: { chord: 'sine', bass: 'triangle', lead: 'triangle' }, leadVol: 1.7, vol: 1.45,
    sections: [
      part('C Am Dm G', '7 . 4 . 7 . | 12 . . . 9 . | 9 . 5 . 9 . | 11 . . . 7 .'),
      part('F C G C', '9 . 12 . 9 . | 7 . 4 . 0 . | 2 . 7 . 11 . | 12 . . . . .'),
    ],
    order: [0, 0, 1, 0, 1, 1, 0, 1],
  },
  {
    // The compressor has rhythm.
    name: 'CHEST FREEZER FUNK', mood: 'shop', step: 0.135, swing: 0.15, bar: 16, key: 196,
    kick: 'x..x......x..x..', snare: '....x.......x..x', hat: 'xxx.xxx.xxx.xxx.', stab: '..x..x....x.....', ring: 0.09, bass: 'r..o..r.f.o.r...',
    voices: { chord: 'square', bass: 'triangle', lead: 'sawtooth' }, leadVol: 0.8, vol: 0.9,
    sections: [
      part('Dm7 G7 Dm7 G7', '5 . 2 5 . 7 . 5 | 11 . 7 . 5 . 2 . | 9 . 5 9 . 12 . 9 | 11 9 7 . 5 . 7 .'),
      part('Fmaj7 Em7 Dm7 G7', '9 . . 12 . 9 . . | 7 . . 11 . 7 . . | 5 . 9 . 12 . 9 5 | 7 . . . . . . .'),
    ],
    order: [0, 0, 1, 0, 0, 1],
  },
  {
    // Surf guitar and poor decisions.
    name: 'CLEAN UP ON AISLE FOUR', mood: 'fight', step: 0.095, swing: 0, bar: 16, key: 220,
    kick: 'x...x...x...x...', snare: '....x.x.....x...', hat: 'x.x.x.x.x.x.x.x.', stab: 'x.....x...x.....', ring: 0.14, bass: 'r.r.r.r.r.r.f.o.',
    voices: { chord: 'sawtooth', bass: 'triangle', lead: 'sawtooth' }, leadVol: 1.1, vol: 1,
    sections: [
      part('Am Am F E', '9 9 12 9 16 9 12 9 | 9 9 12 9 17 16 12 9 | 5 5 9 5 12 5 9 5 | 4 4 8 4 11 8 4 8'),
      part('Dm Am E Am', '14 . 17 . 14 . 9 . | 12 . 16 . 12 . 9 . | 11 . 8 . 11 . 16 . | 12 11 9 . 9 . . .'),
    ],
    order: [0, 0, 1, 0, 1, 1],
  },
  {
    // Fill in all three copies.
    name: 'INCIDENT REPORT', mood: 'fight', step: 0.105, swing: 0, bar: 16, key: 196,
    kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', stab: 'x..x..x.........', ring: 0.16, bass: 'rr.rr.rrr.rr.r.r',
    voices: { chord: 'square', bass: 'sawtooth', lead: 'square' }, leadVol: 1, vol: 1.1,
    sections: [
      part('Dm Dm Bb A', '14 . 14 17 . 14 . 21 | 19 . 17 . 16 . 14 . | 17 . 17 22 . 17 . 14 | 13 . 16 . 21 . 19 .'),
      part('Gm Dm A Dm', '10 . 14 . 19 . 14 . | 9 . 14 . 17 . 14 . | 16 . 13 . 9 . 13 . | 14 . . . 14 14 14 .'),
    ],
    order: [0, 0, 1, 0, 1],
  },
  {
    // He would like to speak to you.
    name: 'THE REGIONAL MANAGER', mood: 'boss', step: 0.112, swing: 0, bar: 16, key: 175,
    kick: 'x..xx..xx..xx.x.', snare: '....x.......x.xx', hat: 'x.x.x.x.x.x.x.x.', stab: 'x.......x.......', ring: 0.7, bass: 'r.rrr.rrr.rrf.f.',
    voices: { chord: 'sawtooth', bass: 'sawtooth', lead: 'square' }, leadVol: 1.1, vol: 1,
    sections: [
      part('Cm Ab Fm G', '12 . 15 . 19 . 15 . | 20 . 19 . 15 . 12 . | 17 . 20 . 24 . 20 . | 19 . 23 . 26 . 23 .'),
      part('Cm G Ab G', '24 . . 23 . . 19 . | 23 . . 19 . . 14 . | 20 . 15 . 12 . 15 . | 14 14 . 14 11 . 14 .'),
    ],
    order: [0, 0, 1, 0, 1],
  },
  {
    // A music box nobody wound up.
    name: '1:00 AM', mood: 'hour', step: 0.17, swing: 0, bar: 6, key: 262,
    kick: '......', snare: '......', hat: '......', stab: '......', ring: 0.8, bass: 'r.....',
    voices: { chord: 'sine', bass: 'sine', lead: 'sine' }, leadVol: 2.6, vol: 1,
    sections: [part('Am E Am Dm', '21 . 16 . 12 . | 20 . 16 . 11 . | 21 . 24 . 16 . | 17 . 14 . 9 .'), part('F E Am Am', '17 . 12 . 9 . | 16 . 11 . 8 . | 9 . . 12 . . | 16 . . . . .')],
    order: [0, 0, 1, 0, 1],
  },
];

export const songSteps = (t: Track) => t.order.reduce((s, i) => s + t.sections[i].chords.length * t.bar, 0);

/** What is written at one step of a song: the place in the bar, the chord, and the tune's note if it has one there. */
export function readAt(t: Track, at: number) {
  let k = at;
  let s = t.sections[t.order[0]];
  for (const i of t.order) {
    s = t.sections[i];
    const len = s.chords.length * t.bar;
    if (k < len) break;
    k -= len;
  }
  const every = (s.chords.length * t.bar) / s.lead.length;
  return { n: k % t.bar, chord: s.chords[Math.floor(k / t.bar)], lead: k % every ? null : s.lead[k / every] };
}

/** Deals songs out like cards, so nothing comes round again until everything else has had a go. */
export class Playlist {
  private left = new Map<Mood, Track[]>();
  now: Track | null = null;
  next(mood: Mood, random = Math.random): Track {
    let pool = this.left.get(mood);
    if (!pool?.length) {
      pool = TRACKS.filter((t) => t.mood === mood);
      // Never the same one twice running, even across a reshuffle.
      if (pool.length > 1) pool = pool.filter((t) => t !== this.now);
      this.left.set(mood, pool);
    }
    return (this.now = pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
}
