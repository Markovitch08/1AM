import * as THREE from 'three';
import { g } from '../core/ctx';
import { wrap } from '../core/ui';
import { chance, clamp, damp, lerp, pick, rand } from '../core/util';
import type { Character } from '../chars/character';
import { CustomerBrain } from '../chars/customer';
import { MonsterBrain } from '../chars/monster';
import type { Hand } from '../player/hand';
import type { Item } from '../world/items';
import { SPOT, TOP } from '../world/layout';
import { Board, type Choice } from './board';
import { Guide } from './guide';
import { MONSTERS, type Monster, type MonsterId } from './monsters';
import { NIGHTS, type Beat, type Night } from './nights';
import { grade, newStats, RECIPES, type NightStats, type RecipeId, type Remark } from './orders';
import { LAST, tuning, type Tuning } from './difficulty';
import { byId, PEOPLE, STRANGERS, type Person } from './people';
import { Stalker } from './stalker';
import { better, load, store, type Save } from './save';
import { buy, canAfford, money, takeHome, WARES } from './shop';

type State = 'title' | 'call' | 'shift' | 'closing' | 'summary' | 'sandbox';

/** What went wrong with an order, in plain words. The first that applies is shown. */
const NOTES: Record<Remark, string> = { nothing: 'you served nothing', raw: 'the meat was raw', burnt: 'it was burnt', missing: 'something was missing', free: 'not everything was scanned', overcharged: 'something was scanned twice', weird: 'not what they ordered', slow: 'too slow', perfect: '', fine: '', fried: '' };
/** What the player has shown they can do by getting an order right. */
const SKILL: Record<RecipeId, string> = { burger: 'burger', cheeseburger: 'burger', works: 'burger', hotdog: 'hotdog', dogsauce: 'hotdog', fries: 'fries', coffee: 'drink', cola: 'drink', slush: 'drink' };
const _f = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Runs the shift: who turns up and when, the clock, money, story, menus and the sandbox. */
export class Director {
  state: State = 'title';
  queue: CustomerBrain[] = [];
  current: CustomerBrain | null = null;
  stats: NightStats = newStats();
  save: Save;
  night = 0;
  board = new Board();
  guide = new Guide();
  private plan: Night = NIGHTS[0];
  private beat = 0;
  private gap = 0;
  private paused = false;
  private t = 0;
  private oneam = false;
  private blackUntil = 0;
  private callLine = -1;
  callT = 0;
  /** The phone has left its cradle, so putting it back hangs up. */
  private lifted = false;
  private phoneSpeaker = { bubbleAt: new THREE.Vector3(), name: 'DALE' };
  private incidentAt = 0;
  private incidentMin = -1;
  private lastIncident = 'opening day';
  private koTonight = new Set<string>();
  private closingT = 0;
  /** What hangs on the wall tonight. */
  private arsenal: string[] = [];
  private foughtAt = -99;
  private smackAt = -9;
  /** How hard everything is right now. */
  tune: Tuning = tuning(0, false);
  stalker = new Stalker();
  /** Strangers seen tonight, extra customers still to come mid-fight, and seconds until the next arrival in one. */
  private seen = new Set<string>();
  private walkIns = 0;
  private rushT = 0;
  // Sandbox dials.
  private box = { customers: true, monsters: true, moon: false, slow: false, big: false, heat: 0 };

  constructor() {
    this.save = load(NIGHTS.length);
    this.night = this.save.night;
  }

  get playing() {
    return this.state === 'shift' || this.state === 'sandbox' || this.state === 'call' || this.state === 'closing';
  }

  get ringing() {
    return this.state === 'call' && this.callLine < 0 && this.callT > 1;
  }
  /** This night has been finished before, so its phone call is old news. */
  get heardBefore() {
    return !!(this.save.grades[this.night] || this.save.hardGrades[this.night]);
  }
  /** The lull after the clock sticks, with nobody about. */
  get quiet() {
    return this.state === 'shift' && this.oneam && !g.cast.customers.length && !g.cast.monsters.length;
  }

  /** Report card for the difficulty being played. */
  private get grades() {
    return this.save.hard ? this.save.hardGrades : this.save.grades;
  }

  // ---- Menus ----
  /** Where a menu goes: arm's length in VR, further off on a flat screen so all of it fits. */
  private front() {
    const xr = g.player.input.xr;
    const f = g.player.forward.clone().setY(0);
    if (f.lengthSq() < 0.01) f.set(0, 0, -1);
    f.normalize();
    const at = g.player.head.clone().addScaledVector(f, xr ? 0.62 : 1.15);
    at.y = xr ? clamp(g.player.head.y - 0.42, 0.85, 1.5) : 1.42;
    return { at, yaw: Math.atan2(-f.x, -f.z) };
  }
  private sign(c: CanvasRenderingContext2D, w: number, h: number, title: string, lines: string[], color = '#ef6a3d') {
    c.fillStyle = '#0f2b2d';
    c.fillRect(0, 0, w, h);
    c.fillStyle = color;
    c.fillRect(0, h - 18, w, 18);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffe14f';
    let s = 110;
    do c.font = `${s}px Bungee`;
    while (c.measureText(title).width > w - 60 && (s -= 4) > 30);
    c.fillText(title, w / 2, 100);
    c.fillStyle = '#f6efd9';
    c.font = '600 42px "Barlow Condensed"';
    let y = 200;
    for (const l of lines.flatMap((x) => wrap(c, x, w - 70))) {
      c.fillText(l, w / 2, y);
      y += 47;
    }
  }

  title() {
    this.reset();
    this.state = 'title';
    g.store.creep = 0;
    g.store.setClock('10:00 PM');
    g.player.toSpawn();
    this.titleBoard();
  }
  private titleBoard() {
    const n = this.night;
    const gr = this.grades[n];
    const hard = this.save.hard;
    const cont: Choice[] = [
      { label: `NIGHT ${n + 1}`, sub: NIGHTS[n].title + (gr ? `  (best: ${gr})` : ''), color: '#ef6a3d', wide: true, act: () => this.startNight(n) },
      { label: '<', sub: 'earlier night', off: n === 0, act: () => this.pickNight(n - 1) },
      { label: '>', sub: 'later night', off: n >= this.save.night, act: () => this.pickNight(n + 1) },
      { label: 'SANDBOX', sub: 'endless, no rules', color: '#c2376e', act: () => this.startSandbox() },
      { label: 'OPTIONS', act: () => this.options(() => this.titleBoard()) },
      this.shopKey(() => this.titleBoard()),
      { label: hard ? 'HARD' : 'NORMAL', sub: hard ? 'rushed and lied to' : 'hit to make it hard', color: hard ? '#c3202b' : '#1d5f5a', act: () => ((this.save.hard = !hard), store(this.save), this.titleBoard()) },
    ];
    const { at, yaw } = this.front();
    this.board.show((c, w, h) => this.sign(c, w, h, '1AM MART', ['Night clerk wanted. No experience needed.', g.player.input.xr ? 'Punch a button to clock in.' : 'Click a button to clock in.']), cont, at, yaw);
  }
  private shopKey(back: () => void, wide = false): Choice {
    const s = this.save;
    return { label: 'WEAPONS', sub: `${money(s.cash)} to spend`, color: canAfford(s) ? '#f3c51b' : undefined, wide, act: () => this.shop(back) };
  }
  /** Wages in, blunt objects out. */
  private shop(back: () => void) {
    const s = this.save;
    const { at, yaw } = this.front();
    const done = s.owned.length >= WARES.length;
    this.board.show(
      (c, w, h) => this.sign(c, w, h, 'WEAPONS', [`You have ${money(s.cash)}.`, done ? 'You own all of it. Dale is a little worried.' : 'Yours for good. It hangs on the wall behind the counter.', 'Earn more by putting cash in the drawer.'], '#f3c51b'),
      [
        ...WARES.map((w): Choice => {
          const own = s.owned.includes(w.id);
          const short = w.price - s.cash;
          return {
            label: w.label,
            sub: own ? 'yours' : short > 0 ? `${money(w.price)}, ${money(short)} short` : `${money(w.price)}, ${w.perk}`,
            off: own || short > 0,
            color: '#2c8f86',
            act: () => {
              if (!buy(s, w.id)) return;
              store(s);
              g.items.hang(w.id);
              g.sfx.cash(at);
              this.shop(back);
            },
          };
        }),
        { label: 'BACK', color: '#ef6a3d', act: back },
      ],
      at,
      yaw,
    );
  }
  private pickNight(n: number) {
    this.night = clamp(n, 0, this.save.night);
    this.titleBoard();
  }
  private options(back: () => void) {
    const s = g.player.settings;
    const redo = () => {
      g.player.saveSettings();
      this.options(back);
    };
    const { at, yaw } = this.front();
    this.board.show(
      (c, w, h) => this.sign(c, w, h, 'OPTIONS', [`Turning: ${s.snapTurn ? 'snap' : 'smooth'}`, `Comfort vignette: ${s.comfort ? 'on' : 'off'}`, `Height offset: ${s.height > 0 ? '+' : ''}${Math.round(s.height * 100)} cm`, `Volume: ${Math.round(s.volume * 100)}%`, `Pointing at the next job: ${{ auto: 'only if you are stuck', always: 'always', off: 'never' }[s.guide]}`]),
      [
        { label: 'TURNING', act: () => ((s.snapTurn = !s.snapTurn), redo()) },
        { label: 'VIGNETTE', act: () => ((s.comfort = !s.comfort), redo()) },
        { label: 'TALLER', act: () => ((s.height = Math.min(0.6, s.height + 0.05)), redo()) },
        { label: 'SHORTER', act: () => ((s.height = Math.max(-0.3, s.height - 0.05)), redo()) },
        { label: 'LOUDER', act: () => ((s.volume = Math.min(1, s.volume + 0.1)), redo()) },
        { label: 'QUIETER', act: () => ((s.volume = Math.max(0, s.volume - 0.1)), redo()) },
        { label: 'GUIDE', sub: s.guide, wide: true, act: () => ((s.guide = s.guide === 'auto' ? 'always' : s.guide === 'always' ? 'off' : 'auto'), redo()) },
        { label: 'BACK', color: '#ef6a3d', wide: true, act: back },
      ],
      at,
      yaw,
    );
  }
  toggleMenu() {
    if (this.state === 'title' || this.state === 'summary') return;
    if (this.board.open) return this.closeMenu();
    this.state === 'sandbox' ? this.sandboxBoard() : this.pauseBoard();
  }
  private closeMenu() {
    this.board.hide();
    this.paused = false;
  }
  private pauseBoard() {
    this.paused = true;
    const { at, yaw } = this.front();
    this.board.show(
      (c, w, h) => this.sign(c, w, h, 'ON A BREAK', [`Night ${this.night + 1}: ${this.plan.title}${this.save.hard ? ' (hard)' : ''}`, `Earned so far: ${money(this.stats.pay)}`, ...this.plan.tips.map((t) => `${t}.`)]),
      [
        { label: 'BACK TO WORK', color: '#ef6a3d', wide: true, act: () => this.closeMenu() },
        { label: 'OPTIONS', act: () => this.options(() => this.pauseBoard()) },
        { label: 'RESTART', act: () => this.startNight(this.night) },
        { label: 'QUIT TO TITLE', wide: true, color: '#7d141c', act: () => this.title() },
      ],
      at,
      yaw,
    );
  }
  private sandboxBoard() {
    const b = this.box;
    const again = () => this.sandboxBoard();
    const spawn = (id: MonsterId): Choice => ({ label: MONSTERS[id].title.replace('THE REGIONAL MANAGER', 'THE BOSS').replace('THE LONG ONE', 'LONG ONE'), color: '#6a4fa0', act: () => void (g.cast.monster(id, { x: rand(-1, 1), z: rand(-4.2, -3.2) }), g.store.flicker(0.5)) });
    const { at, yaw } = this.front();
    this.board.show(
      (c, w, h) => this.sign(c, w, h, 'SANDBOX', ['Purple buttons summon things.', `Score: ${this.stats.served} served, ${this.stats.humansOut + this.stats.monstersOut} flattened`, `Damage: $${this.stats.damages}`], '#c2376e'),
      [
        { label: 'CLOSE', color: '#ef6a3d', act: () => this.closeMenu() },
        { label: 'REPAIR ALL', sub: 'and restock', act: () => (this.repairAll(), this.closeMenu()) },
        { label: 'PEOPLE', sub: b.customers ? 'on' : 'off', act: () => ((b.customers = !b.customers), again()) },
        { label: 'MONSTERS', sub: b.monsters ? 'on' : 'off', act: () => ((b.monsters = !b.monsters), again()) },
        { label: 'GRAVITY', sub: b.moon ? 'moon' : 'earth', act: () => ((b.moon = !b.moon), this.dials(), again()) },
        { label: 'TIME', sub: b.slow ? 'slow motion' : 'normal', act: () => ((b.slow = !b.slow), again()) },
        { label: 'THE HOUR', sub: g.store.creep ? 'one o\u2019clock' : 'normal', act: () => ((g.store.creep = g.store.creep ? 0 : 1), g.store.setClock(g.store.creep ? '1:00 AM' : 'LATE'), again()) },
        { label: 'PERSON', color: '#6a4fa0', act: () => this.spawnRandomPerson() },
        spawn('ghoul'),
        spawn('ghost'),
        spawn('trench'),
        spawn('gremlin'),
        spawn('long'),
        spawn('copycat'),
        spawn('boss'),
        { label: 'QUIT', color: '#7d141c', act: () => this.title() },
      ],
      at,
      yaw,
      4,
    );
  }
  menuAt(o: THREE.Vector3, d: THREE.Vector3) {
    return this.board.pick(o, d);
  }
  touch(h: Hand) {
    this.board.touch(h);
  }

  // ---- Starting and stopping ----
  private repairAll() {
    for (const h of g.player.hands) h.let();
    g.store.reset();
    g.fx.clear();
    g.items.restock(this.arsenal);
    g.stations.reset();
    for (const c of g.cast.customers) if (c.brain instanceof CustomerBrain) c.brain.leave();
    this.current = null;
  }
  private reset(arsenal = this.save.owned) {
    this.arsenal = arsenal;
    this.board.hide();
    this.paused = false;
    g.cast.clear();
    this.queue = [];
    this.current = null;
    this.repairAll();
    this.stats = newStats();
    this.stalker.reset();
    this.beat = 0;
    this.gap = 2;
    this.t = 0;
    this.oneam = false;
    this.blackUntil = 0;
    this.koTonight.clear();
    this.seen.clear();
    this.incidentAt = g.time;
    this.box = { customers: true, monsters: true, moon: false, slow: false, big: false, heat: 0 };
    this.dials();
    g.player.health = 100;
    g.player.down = 0;
  }
  private dials() {
    g.physics.world.gravity = { x: 0, y: this.box.moon ? -1.9 : -9.81, z: 0 };
  }

  startNight(n: number) {
    this.reset();
    this.night = n;
    this.plan = NIGHTS[n];
    this.tune = tuning(n, this.save.hard);
    this.walkIns = this.tune.walkIns;
    this.rushT = this.tune.rush[0];
    this.state = 'call';
    this.callLine = -1;
    this.callT = 0;
    this.lifted = false;
    g.player.toSpawn();
    g.store.setClock('10:00 PM');
    g.ui.announce(`NIGHT ${n + 1}`, this.plan.title + (this.save.hard ? ' (HARD)' : ''), 3.5);
    g.sfx.jingle(true);
  }
  startSandbox() {
    // Everything is on the wall here, paid for or not.
    this.reset(WARES.map((w) => w.id));
    this.state = 'sandbox';
    this.tune = this.sandboxTune(0);
    g.player.toSpawn();
    g.store.setClock('LATE');
    g.ui.announce('SANDBOX', g.player.input.xr ? 'Y button opens the control board' : 'M opens the control board', 4.5, '#ff7ab8');
    g.sfx.jingle(true);
  }

  // ---- The phone ----
  private runCall(dt: number) {
    this.callT += dt;
    const phone = g.items.all.find((i) => i.def.id === 'phone');
    const at = phone?.pos ?? new THREE.Vector3(SPOT.phone.x, TOP + 0.1, SPOT.phone.z);
    if (this.callLine < 0) this.phoneSpeaker.bubbleAt.copy(at).y += 0.05;
    else {
      // Subtitles stay in front of the player, not at the ear the phone is against.
      _f.copy(g.player.forward).setY(0).normalize();
      _p.copy(g.player.head).addScaledVector(_f, 1.25).y -= 0.55;
      const b = this.phoneSpeaker.bubbleAt;
      if (b.distanceTo(_p) > 3) b.copy(_p);
      else b.lerp(_p, damp(4, dt));
    }
    if (this.callLine < 0) {
      g.sfx.ring(at);
      if (this.callT > 2.5 && this.callT - dt <= 2.5 && g.player.settings.guide === 'off') g.ui.announce('ANSWER THE PHONE', 'red phone, on your left', 5);
      if (phone?.held) {
        this.callLine = 0;
        this.callT = 0;
        this.speak(0);
      } else if (this.callT > 24) {
        // Nobody misses the instructions.
        this.callLine = 0;
        this.callT = 0;
        g.ui.announce('DALE IS ON SPEAKER', 'You did not do that.', 2.5);
        this.speak(0);
      }
      return;
    }
    const line = this.plan.call[this.callLine];
    const home = !phone || Math.hypot(phone.pos.x - SPOT.phone.x, phone.pos.y - TOP - 0.08, phone.pos.z - SPOT.phone.z) < 0.16;
    if (!home) this.lifted = true;
    else if (this.lifted && !phone?.held) return this.openShop('You hung up on Dale.');
    if (this.callT > 1.9 + line.length * 0.058) {
      this.callLine++;
      this.callT = 0;
      if (this.callLine >= this.plan.call.length) this.openShop();
      else this.speak(this.callLine);
    }
  }
  private speak(i: number) {
    const line = this.plan.call[i];
    g.sfx.babble(this.phoneSpeaker.bubbleAt, line, 1.05);
    g.ui.say(this.phoneSpeaker, line, 2 + line.length * 0.058, 'calm', 'DALE');
  }
  private openShop(note = '') {
    this.state = 'shift';
    this.gap = 1.5;
    g.ui.hush(this.phoneSpeaker);
    g.ui.announce('OPEN', note, 2.5);
  }

  // ---- Beats ----
  private runShift(dt: number) {
    this.gap -= dt;
    const living = g.cast.customers.length;
    const hostile = g.cast.monsters.length;
    const beats = this.plan.beats;
    if (hostile) this.rush(dt, living);
    // The first one is already on their way when it starts.
    else this.rushT = Math.min(this.rushT, 2);
    if (this.beat >= beats.length) {
      if (!living && !hostile) {
        this.closingT += dt;
        if (this.closingT > 1.5) this.close();
      } else this.closingT = 0;
      return;
    }
    if (this.gap > 0) return;
    const b = beats[this.beat];
    const room = this.beat < 2 ? 1 : g.lowPower ? 2 : 3;
    if (b.t === 'oneam' || b.t === 'boss') {
      if (living || hostile) return;
    } else if (b.t === 'raid') {
      if (living > 1 || hostile) return;
    } else if (b.t === 'person' || b.t === 'impostor') {
      if (hostile || living >= room) return;
      // An impostor gets the stage more or less to itself.
      if (b.t === 'impostor' && living > 1) return;
      if (this.queue.some((q) => q.v.disguise)) return;
    }
    this.play(b);
    this.beat++;
    this.gap = rand(4, 8);
  }
  /** Nobody stops needing milk because there is a fight on. */
  private rush(dt: number, living: number) {
    const t = this.tune;
    if (!t.walkIns || (this.rushT -= dt) > 0) return;
    if (living >= 2 || g.cast.active.filter((c) => !c.out).length >= (g.lowPower ? 5 : 7)) return;
    const b = this.plan.beats[this.beat];
    if (b?.t === 'person') {
      this.play(b);
      this.beat++;
    } else if (this.walkIns > 0) {
      this.walkIns--;
      const p = this.stranger();
      if (chance(0.55)) this.visit(p, 1, []);
      else this.visit(p, 0, [pick(['coffee', 'cola', 'fries'] as RecipeId[])]);
    } else return;
    this.rushT = rand(...t.rush);
  }
  /** Somebody unfamiliar who has not been in yet tonight. */
  private stranger(): Person {
    const here = new Set(g.cast.active.map((c) => c.name));
    const free = [...STRANGERS, ...PEOPLE].filter((p) => !this.koTonight.has(p.id) && !here.has(p.name));
    const fresh = free.filter((p) => STRANGERS.includes(p) && !this.seen.has(p.id));
    const p = pick(fresh.length ? fresh : free.length ? free : STRANGERS);
    this.seen.add(p.id);
    return p;
  }
  private sendImpostor(as: MonsterId, products: number, food: RecipeId[], copy?: string) {
    const act = as !== 'trench' && chance(this.tune.sly) ? (as === 'copycat' ? byId(copy ?? 'priya') : this.stranger()) : undefined;
    return g.cast.impostor(as, products, food, copy, act);
  }
  private play(b: Beat) {
    switch (b.t) {
      case 'person':
        // Regulars you flattened earlier tonight stay flattened.
        if (this.koTonight.has(b.id)) {
          const other = PEOPLE.filter((p) => !this.koTonight.has(p.id));
          this.visit(pick(other), b.products, b.food ?? []);
        } else this.visit(b.id === 'stranger' ? this.stranger() : byId(b.id), b.products, b.food ?? []);
        break;
      case 'impostor':
        this.sendImpostor(b.as, b.products, b.food ?? [], b.copy);
        break;
      case 'oneam':
        this.oneam = true;
        g.store.creep = 1;
        g.store.setClock('1:00 AM');
        g.store.flicker(2.2);
        g.sfx.sting();
        g.ui.announce('1:00 AM', b.note, 5, '#ff5a4a');
        this.gap = 7;
        break;
      case 'blackout':
        this.blackUntil = g.time + b.secs;
        g.sfx.boom({ x: 0, y: 2, z: -2 });
        g.ui.announce('BLACKOUT', 'Stay where the light is.', 3.5, '#ff5a4a');
        break;
      case 'raid':
        g.sfx.sting();
        g.store.flicker(1.5);
        for (const id of b.pack) g.cast.monster(id);
        for (let i = 0; i < this.tune.pack; i++) g.cast.monster(pick(b.pack));
        for (const id of new Set(b.pack)) this.meet(MONSTERS[id]);
        break;
      case 'boss':
        g.store.flicker(3);
        g.sfx.sting();
        g.cast.monster('boss', { x: 0, z: -7.5 });
        this.meet(MONSTERS.boss, true);
        break;
    }
  }
  private visit(p: Person, products: number, food: RecipeId[]) {
    if (this.state === 'shift' && products < 3 && chance(this.tune.extra)) products++;
    return g.cast.customer(p, products, food, (this.save.grudges[p.id] ?? 0) > 0, this.tune.patience);
  }

  // ---- Sandbox ----
  private spawnRandomPerson() {
    const here = new Set(g.cast.active.map((c) => c.name));
    const p = pick([...PEOPLE, ...STRANGERS].filter((x) => !here.has(x.name)));
    const foods = Object.keys(RECIPES) as RecipeId[];
    const n = chance(0.65) ? Math.ceil(rand(0.01, 2.99)) : 0;
    this.visit(p, n, n === 0 || chance(0.35) ? [pick(foods)] : []);
  }
  /** Warms up over ten minutes, but nobody summons a ghoul to watch it flail. */
  private sandboxTune(heat: number) {
    const t = tuning(heat * LAST, this.save.hard);
    return { ...t, brawl: Math.max(t.brawl, 0.6) };
  }
  private runSandbox(dt: number) {
    this.gap -= dt;
    this.box.heat += dt;
    if (this.gap > 0) return;
    const heat = clamp(this.box.heat / 600, 0, 1);
    this.tune = this.sandboxTune(heat);
    this.gap = rand(8, 14) * lerp(1, 0.55, heat);
    const people = g.cast.customers.length;
    const foes = g.cast.monsters.length;
    const cap = g.lowPower ? 4 : 5;
    if (people + foes >= cap) return;
    const spook = this.box.monsters && foes < (heat > 0.5 || this.save.hard ? 2 : 1) && chance(0.3 + heat * 0.25);
    if (spook) {
      const ids: MonsterId[] = ['ghoul', 'ghost', 'trench', 'copycat', 'long'];
      const id = pick(heat < 0.15 ? ids.slice(0, 3) : ids);
      if (chance(0.25)) g.cast.monster(id);
      else this.sendImpostor(id, chance(0.5) ? 1 : 0, chance(0.5) ? [pick(['coffee', 'hotdog', 'fries'] as RecipeId[])] : [], pick(PEOPLE).id);
    } else if (this.box.customers && people < 3) this.spawnRandomPerson();
  }

  // ---- On the cameras ----
  /** Whatever is out there comes closer while nobody has it on the monitor. */
  private haunt(dt: number) {
    const s = this.stalker;
    // The first night with it, it waits for the clock to stick.
    const on = this.state === 'shift' ? this.oneam || this.night > 3 : this.state === 'sandbox' && this.box.monsters && this.box.heat > 60;
    if (!on) return void (s.at && s.reset());
    const cam = g.stations.cameras;
    const full = g.cast.monsters.length > 1 || g.cast.active.filter((c) => !c.out).length >= (g.lowPower ? 5 : 7);
    const was = s.at;
    const move = s.update(dt, this.tune.stalk, cam.watching(1) ? 1 : cam.watching(2) ? 2 : 0, full);
    if (!move) return;
    const spot = (s.at ?? was) === 1 ? { x: -0.6, y: 0.4, z: -6.4 } : { x: 3.6, y: 1, z: 3.6 };
    if (move === 'step') g.sfx.footfall(spot, s.near);
    else if (move === 'gone') g.sfx.beep(new THREE.Vector3(SPOT.cctv.x, TOP + 0.2, SPOT.cctv.z));
    else {
      const id = pick(this.state === 'sandbox' || this.night > 3 ? (['ghoul', 'long', 'ghost'] as const) : (['ghoul'] as const));
      g.cast.monster(id, was === 1 ? { x: 0, z: -4.1 } : { x: 3.6, z: 3.2 });
      g.store.flicker(1.6);
      g.sfx.sting();
      g.ui.announce('IT GOT IN', was === 1 ? 'Nobody was watching the car park.' : 'Nobody was watching the stockroom.', 3.5, '#ff5a4a');
      this.meet(MONSTERS[id]);
    }
  }

  // ---- Things that happen ----
  /** Let the next in line past somebody who is stuck. */
  overtake(b: CustomerBrain) {
    const [a, next, ...rest] = this.queue;
    if (a !== b || !next) return false;
    this.queue = [next, a, ...rest];
    return true;
  }
  unqueue(b: CustomerBrain) {
    this.queue = this.queue.filter((q) => q !== b);
    if (this.current === b) {
      this.current = null;
      g.stations.setOrder(null);
      g.stations.resetSale();
    }
  }
  bell() {
    if (this.state === 'call' && this.callLine >= 0) return this.openShop('You hung up on Dale.');
    const c = this.current;
    if (!c) {
      const sleeper = g.cast.active.find((x) => x.out && x.human);
      if (this.state === 'shift' && sleeper && chance(0.4)) g.ui.announce('NOBODY HERE', 'Well. Nobody conscious.', 2);
      return;
    }
    const goods = c.order.products.length;
    const ordered = c.order.food;
    const v = c.ring();
    if (!v) return;
    this.unqueue(c);
    if (c.v.disguise) return;
    this.stats.served++;
    this.stats.scoreSum += v.score;
    // Patience left on the table, wrong change, free goods: all of it is in the verdict already.
    this.stats.tips += v.tip;
    const tip = v.tip ? `tip: $${v.tip.toFixed(2)}` : 'no tip';
    const why = v.remarks.map((r) => NOTES[r]).find(Boolean);
    if (v.score >= 95) g.ui.announce('PERFECT', tip, 1.8, '#7dffb0');
    else g.ui.announce(v.score >= 75 ? 'GOOD' : v.score >= 50 ? 'GOOD ENOUGH' : 'TERRIBLE', `${why ? `${why}, ` : ''}${tip}`, 2.6, v.score >= 50 ? '#ffe14f' : '#ff8a5a');
    this.guide.learned('bell');
    if (goods && !v.remarks.includes('free')) this.guide.learned('scan');
    if (v.score >= 80) for (const id of ordered) this.guide.learned(SKILL[id]);
  }
  bank(value: number) {
    this.stats.pay += value;
    this.guide.learned('cash');
    g.ui.announce(`+$${value.toFixed(2)}`, '', 1.1, '#7dffb0');
  }
  /** Hitting it changes the station, like any good radio. */
  smackRadio() {
    if (g.time - this.smackAt < 0.6) return;
    this.smackAt = g.time;
    g.ui.announce(g.sfx.skip().name, 'on the radio', 1.8, '#7de3ff');
  }
  scanned() {}
  picked(_it: Item) {}
  vaulted() {
    this.guide.learned('vault');
  }
  note(what: string) {
    this.lastIncident = what;
    this.incidentAt = g.time;
    this.incidentMin = -1;
  }
  damage(cost: number, what: string) {
    if (!this.playing) return;
    this.stats.damages += cost;
    this.note(`${what} destroyed`);
    for (const c of g.cast.customers) if (c.brain instanceof CustomerBrain) c.brain.witness();
  }
  walkout() {
    this.stats.walkouts++;
  }
  brawl(p: Person) {
    this.note(`${p.name} would like a word`);
  }
  humanOut(p: Person, _c: Character, served: boolean) {
    this.koTonight.add(p.id);
    if (!served || this.state === 'shift') this.stats.humansOut++;
    this.save.grudges[p.id] = (this.save.grudges[p.id] ?? 0) + 1;
    store(this.save);
    this.note(`${p.name} fell over`);
    g.ui.announce('CUSTOMER DOWN', `${p.name} is done for the night`, 2.4, '#ffe14f');
    for (const c of g.cast.customers) if (c.brain instanceof CustomerBrain) c.brain.witness();
  }
  monsterIn(m: Monster) {
    this.meet(m, true);
    this.note(`${m.title.toLowerCase()} on premises`);
  }
  private meet(m: Monster, always = false) {
    const first = !this.save.met.includes(m.id);
    if (first) {
      this.save.met.push(m.id);
      store(this.save);
    }
    if (first || always) g.ui.announce(m.title, first ? m.tip : '', first ? 4.5 : 1.8, '#ff5a4a');
  }
  monsterOut(m: Monster, _c: Character) {
    if (m.id !== 'trench') this.stats.monstersOut++;
    this.guide.learned('fight');
    if (m.id === 'ghost' || m.id === 'copycat') this.guide.learned(m.id);
    if (m.id === 'boss') {
      for (const c of g.cast.monsters) c.hit(1, 99, { x: 0, y: 1, z: 0 }, 1, 'item');
      g.fx.slowmo = 1.6;
      g.ui.announce('YOU ARE THE MANAGER NOW', '', 4.5, '#7dffb0');
    }
  }
  /** The player spotted a good impostor before it was ready. */
  caught() {
    this.stats.pay += 5;
    g.ui.announce('GOOD CATCH', 'It was not ready for that. $5 bonus.', 2.4, '#7dffb0');
  }
  turnedAway() {
    this.stats.monstersOut++;
    g.ui.announce('REFUSED SERVICE', 'It went somewhere else. Not your problem.', 2.8, '#7dffb0');
  }
  playerDown() {
    this.stats.playerDowns++;
    this.note('clerk took a nap');
  }
  playerUp() {
    if (this.state === 'shift' && this.stats.playerDowns >= this.tune.downs) {
      this.summary(true);
      return;
    }
    const stolen = this.state === 'shift' && g.cast.monsters.length ? this.stats.pay * this.tune.robbed : 0;
    this.stats.pay -= stolen;
    if (stolen > 0) this.note('till robbed');
    // Give the player room: whatever flattened them wanders back to the door.
    for (const c of g.cast.monsters) {
      if (c.brain) c.pos.set(rand(-1, 1), 0, -4.2);
      c.rig.setVel(new THREE.Vector3());
      c.rig.bodies.forEach((b, i) => {
        const t = b.translation();
        const o = c.rig.pos[0];
        b.setTranslation({ x: c.pos.x + t.x - o.x, y: t.y, z: c.pos.z + t.z - o.z }, true);
        void i;
      });
    }
    const left = this.tune.downs - this.stats.playerDowns;
    g.ui.announce('YOU WAKE UP', this.state === 'sandbox' ? 'Somebody drew on your face.' : `Dale can only cover for you ${left} more time${left === 1 ? '' : 's'}.${stolen > 0 ? ` They took $${stolen.toFixed(2)} from the till.` : ''}`, 4);
  }

  // ---- Closing time ----
  private close() {
    this.state = 'closing';
    this.closingT = 0;
    g.store.creep = 0;
    g.sfx.chime({ x: 0, y: 2.2, z: -4.8 });
  }
  private runClosing(dt: number) {
    this.closingT += dt;
    const k = clamp(this.closingT / 3.2, 0, 1);
    g.store.dawn = k;
    if (this.night === NIGHTS.length - 1) g.store.setClock(k < 0.6 ? '1:00 AM' : '1:01 AM');
    else {
      const mins = Math.floor(lerp(60, 360, k * k));
      g.store.setClock(`${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} AM`);
    }
    if (this.closingT > 4) this.summary(false);
  }
  private summary(failed: boolean) {
    this.state = 'summary';
    g.cast.clear();
    this.queue = [];
    this.current = null;
    g.stations.reset();
    const s = this.stats;
    // Whatever was still lying about on the counter side goes in the drawer.
    for (const i of g.items.all) if (i.def.id === 'cash' && !i.carrier && i.pos.z > 1.1) s.pay += i.value;
    const wage = takeHome(s);
    this.save.cash = Math.round((this.save.cash + wage) * 100) / 100;
    const mark = failed ? 'F' : grade(s);
    const n = this.night;
    const last = n === NIGHTS.length - 1;
    if (!failed) {
      this.grades[n] = better(this.grades[n], mark);
      this.save.night = Math.max(this.save.night, Math.min(NIGHTS.length - 1, n + 1));
      this.save.best = Math.max(this.save.best, s.pay);
    }
    store(this.save);
    g.sfx.jingle(!failed);
    g.player.toSpawn();
    const rows: [string, string][] = [
      ['Served', `${s.served}${s.walkouts ? `  (${s.walkouts} gave up)` : ''}`],
      ['Customers knocked out', String(s.humansOut)],
      ['Things that were not customers', String(s.monstersOut)],
      ['Damages', s.damages ? `$${s.damages}, insured` : 'none. Really?'],
      ['You take home', money(wage)],
    ];
    const next: Choice[] = failed
      ? [{ label: 'TRY AGAIN', color: '#ef6a3d', wide: true, act: () => this.startNight(n) }]
      : last
        ? [{ label: 'SANDBOX', sub: 'it is your store now', color: '#c2376e', wide: true, act: () => this.startSandbox() }]
        : [{ label: `NIGHT ${n + 2}`, sub: NIGHTS[n + 1].title, color: '#ef6a3d', wide: true, act: () => this.startNight(n + 1) }];
    const receipt = () => {
      const { at, yaw } = this.front();
      this.board.show(
        (c, w, h) => {
          c.fillStyle = '#fbf6e4';
          c.fillRect(0, 0, w, h);
          c.fillStyle = failed ? '#7d141c' : '#1d5f5a';
          c.fillRect(0, 0, w, 84);
          c.textBaseline = 'middle';
          c.fillStyle = '#fff';
          c.font = '46px Bungee';
          c.fillText(failed ? 'SHIFT ABANDONED' : last ? 'THE HOUR IS OVER' : `NIGHT ${n + 1} SURVIVED${this.save.hard ? ' (HARD)' : ''}`, 26, 46, w - 60);
          c.font = '38px VT323';
          c.fillStyle = '#1b2328';
          rows.forEach(([a, b], i) => {
            const y = 118 + i * 38;
            c.textAlign = 'left';
            c.fillText(a, 26, y);
            c.textAlign = 'right';
            c.fillText(b, w - 210, y);
          });
          c.textAlign = 'center';
          c.fillStyle = '#c3202b';
          c.font = '150px Bungee';
          c.save();
          c.translate(w - 100, 200);
          c.rotate(-0.14);
          c.fillText(mark, 0, 0);
          c.restore();
          c.fillStyle = '#1b2328';
          c.textAlign = 'left';
          c.font = '600 34px "Barlow Condensed"';
          const say = failed ? 'Dale: "Take five, champ. Then take it again from the top."' : this.plan.outro;
          wrap(c, say, w - 52).slice(0, 3).forEach((l, i) => c.fillText(l, 26, 366 + i * 40));
        },
        [...next, this.shopKey(receipt, true), { label: 'REPLAY', act: () => this.startNight(n) }, { label: 'TITLE', act: () => this.title() }],
        at,
        yaw,
      );
    };
    receipt();
  }

  /** Fraction of normal speed the world should run at. */
  timeScale() {
    if (this.paused) return 0;
    return this.state === 'sandbox' && this.box.slow ? 0.35 : 1;
  }

  update(dt: number, real: number) {
    this.board.update(real);
    if (this.paused) return;
    this.t += dt;
    if (this.state === 'call') this.runCall(dt);
    else if (this.state === 'shift') this.runShift(dt);
    else if (this.state === 'sandbox') this.runSandbox(dt);
    else if (this.state === 'closing') this.runClosing(dt);
    this.haunt(dt);

    if (this.state === 'shift' && !this.oneam) {
      // The evening runs normally until it does not.
      const until = this.plan.beats.findIndex((b) => b.t === 'oneam');
      const k = clamp((this.beat - clamp(this.gap / 8, 0, 1)) / Math.max(1, until), 0, 1);
      const mins = Math.floor(k * 178);
      const h24 = 22 + Math.floor(mins / 60);
      g.store.setClock(`${h24 === 24 ? 12 : h24 % 12}:${String(mins % 60).padStart(2, '0')} ${h24 >= 24 ? 'AM' : 'PM'}`);
    }
    const dark = g.time < this.blackUntil;
    g.store.power = dark ? 0 : 1;
    const min = Math.floor((g.time - this.incidentAt) / 12);
    if (min !== this.incidentMin) {
      this.incidentMin = min;
      g.store.setIncident(min, this.lastIncident);
    }
    const radio = g.items.all.find((i) => i.def.id === 'radio');
    if (g.cast.monsters.length) this.foughtAt = g.time;
    // Give it a few seconds after the last one drops, in case there is another behind it.
    const mood = g.cast.monsters.some((c) => c.brain instanceof MonsterBrain && c.brain.kind === 'boss') ? 'boss' : g.time - this.foughtAt < 4 && this.playing ? 'fight' : 'shop';
    if (radio) g.sfx.music(radio.pos, !dark, g.store.creep, mood);
  }
}
