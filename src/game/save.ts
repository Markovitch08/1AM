/** Progress kept between sessions, in this browser only. */
export interface Save {
  /** Highest night unlocked, 0-based. */
  night: number;
  grades: (string | null)[];
  /** Hard mode: whether it is on, and its own report card. */
  hard: boolean;
  hardGrades: (string | null)[];
  /** How many times each regular has been knocked out. They remember. */
  grudges: Record<string, number>;
  /** Creature types met, so introductions only happen once. */
  met: string[];
  best: number;
  /** Wages not yet spent, and what they were spent on. */
  cash: number;
  owned: string[];
  /** How often each job has been done properly, so the guide knows when to stop. */
  known: Record<string, number>;
}
const KEY = '1am.save';
export const blank = (): Save => ({ night: 0, grades: [], hard: false, hardGrades: [], grudges: {}, met: [], best: 0, cash: 0, owned: [], known: {} });

/** Accepts anything and returns something valid. */
export function parse(raw: string | null, nights: number): Save {
  const s = blank();
  try {
    const o = JSON.parse(raw ?? '{}') as Partial<Save>;
    if (typeof o.night === 'number' && Number.isFinite(o.night)) s.night = Math.max(0, Math.min(nights - 1, Math.floor(o.night)));
    for (const k of ['grades', 'hardGrades'] as const) {
      const list = o[k];
      if (Array.isArray(list)) s[k] = list.slice(0, nights).map((x) => (typeof x === 'string' ? x : null));
    }
    s.hard = o.hard === true;
    if (o.grudges && typeof o.grudges === 'object') for (const [k, v] of Object.entries(o.grudges)) if (typeof v === 'number') s.grudges[k] = v;
    if (Array.isArray(o.met)) s.met = o.met.filter((x): x is string => typeof x === 'string');
    if (typeof o.best === 'number') s.best = o.best;
    if (typeof o.cash === 'number' && Number.isFinite(o.cash)) s.cash = Math.max(0, o.cash);
    if (Array.isArray(o.owned)) s.owned = [...new Set(o.owned.filter((x): x is string => typeof x === 'string'))];
    // The bat used to come with the job. Whoever has already worked here keeps theirs.
    else if (s.night > 0) s.owned = ['bat'];
    if (o.known && typeof o.known === 'object') for (const [k, v] of Object.entries(o.known)) if (typeof v === 'number') s.known[k] = v;
  } catch {
    /* Unreadable save: start fresh. */
  }
  return s;
}
export function load(nights: number): Save {
  try {
    return parse(localStorage.getItem(KEY), nights);
  } catch {
    return blank();
  }
}
export function store(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Storage blocked: the game still works, it just forgets. */
  }
}
const RANK = 'FDCBAS';
export const better = (a: string | null | undefined, b: string) => (!a || RANK.indexOf(b) > RANK.indexOf(a) ? b : a);
