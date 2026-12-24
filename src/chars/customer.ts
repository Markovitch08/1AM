import { g } from '../core/ctx';
import { chance, clamp, pick, rand } from '../core/util';
import { linesOf, type Lines, type Person } from '../game/people';
import { judge, RECIPES, type Order, type RecipeId, type Remark, type Verdict } from '../game/orders';
import type { Disguise } from '../game/monsters';
import type { Item } from '../world/items';
import { DEFS, halfH } from '../world/itemdefs';
import { GONDOLAS, OUTSIDE, QUEUE, SPOT, TOP } from '../world/layout';
import type { Pt } from '../world/nav';
import type { Brain, Character, HitSource } from './character';
import { Fight } from './fight';

type Phase = 'enter' | 'locked' | 'browse' | 'queue' | 'wait' | 'pay' | 'leave' | 'fight' | 'slip';

const REMARKS: Record<Remark, string[]> = {
  perfect: [],
  fine: [],
  free: ['You forgot to charge me for... you know what, never mind. BYE.', 'Wait, is some of this free? Do not answer. I am leaving.'],
  overcharged: ['You scanned that more than once. I can count. A bit.', 'My receipt is longer than my arm.'],
  missing: ['There is a bit missing. An important bit.', 'I ordered a food, and you have given me a suggestion.'],
  raw: ['This is still making farm noises.', 'It is cold AND pink. Bold.', 'I think a vet could save this.'],
  burnt: ['I asked for food, not a crayon.', 'It is so crispy. It is only crispy.', 'Did you cook this with a grudge?'],
  weird: ['What is THIS bit? Do not tell me.', 'I did not order that part. Or that part.', 'Is this a prank or a cuisine?'],
  nothing: ['You have given me nothing. With confidence.', 'Ah. Air. To go.'],
  fried: ['Did you... deep-fry it? ...Do not ever stop.', 'It is fried. Why is it fried. Why is it GOOD.'],
  slow: ['I have aged. Visibly.'],
};
const PUT_DOWN = ['PUT ME DOWN!', 'I did not consent to altitude!', 'This is NOT how checkout works!', 'My shirt! You are stretching my FAVOURITE SHIRT!'];

const askFor = (p: Person | null, o: Order): string => {
  const food = o.food.map((f) => RECIPES[f].name.toLowerCase());
  const list = food.length > 1 ? `${food.slice(0, -1).join(', ')} and ${food.at(-1)}` : food[0];
  if (!p) return food.length ? pick([`I REQUIRE ${list!.toUpperCase()}.`, `GIVE ME ${list!.toUpperCase()}. LIKE A PERSON GETS.`]) : pick(['I PURCHASE THESE.', 'EXCHANGE THESE FOR LESSER PAPER.']);
  if (!food.length) {
    return {
      rude: pick(['Just these. And do not bag it weird.', 'Ring these up. Gently. GENTLY.']),
      old: pick(['Just these bits, dear.', 'I will pay in coins. Get comfortable.']),
      dim: pick(['I would like to buy this from you or whoever.', 'Can I, like, own these?']),
      normal: pick(['Just these, please.', 'These, and maybe a nap.']),
    }[p.kind];
  }
  const also = o.products.length ? 'These, and ' : '';
  return {
    rude: `${also}${also ? 'a' : 'A'} ${list}. And I want it HOT. And I want it NOW.`,
    old: `${also}${also ? 'a' : 'A'} ${list}, please, dear. Not too loud.`,
    dim: `${also}${also ? 'one' : 'One'} ${list}. Is that a thing you do?`,
    normal: `${also ? `${also}a` : 'Could I get a'} ${list}, please?`,
  }[p.kind];
};

export interface Visit {
  person: Person | null;
  products: number;
  food: RecipeId[];
  /** Impostors only. */
  disguise?: Disguise;
  reveal?: (c: Character, ambush: boolean) => void;
  grudge?: boolean;
  patienceMul?: number;
}

/** Someone who came in to buy something. Impostors run this too, right up until they stop pretending. */
export class CustomerBrain implements Brain {
  phase: Phase = 'enter';
  order: Order;
  patience = 1;
  fight: Fight | null = null;
  private t = 0;
  private bag: Item[] = [];
  brought: Item[] = [];
  private shopping: (Item | null)[] = [];
  private stopT = 0;
  private hits = 0;
  private idle = rand(8, 14);
  asked = 0;
  private fuse = rand(13, 24);
  private slipT = rand(5, 9);
  private slipped = 0;
  private exitSide = chance(0.5) ? 1 : -1;
  private bellNag = -99;
  private knock = 0;
  private grabNag = -9;
  private witnessT = -99;
  private itemT = -9;
  /** An impostor somebody saw through before it was ready. */
  private caught = false;
  done = false;

  constructor(readonly c: Character, readonly v: Visit) {
    if (v.disguise?.act) {
      // Good ones hold it together for longer.
      this.fuse = rand(22, 34);
      this.slipT = rand(9, 14);
    }
    this.order = { products: [], food: v.food };
  }

  /** Who they are, or who they are being. */
  private get who(): Person | null {
    return this.v.person ?? this.v.disguise?.act ?? null;
  }
  /** An impostor bad enough at it to say so out loud. */
  private get obvious() {
    return !!this.v.disguise && !this.v.disguise.act;
  }
  private say(k: keyof Lines, mood?: Character['mood']) {
    const p = this.who;
    if (p) this.c.say(pick(linesOf(p, k)), { mood });
  }
  private go(p: Phase) {
    this.phase = p;
    this.t = 0;
  }

  think(dt: number) {
    const { c } = this;
    this.t += dt;
    const shopping = this.phase === 'enter' || this.phase === 'browse' || this.phase === 'queue';
    if (shopping && c.inPit) {
      // Somebody put them behind the counter.
      if (!c.busy) c.jump({ x: clamp(c.pos.x, -1.8, 1.8), z: 0.8 });
      return;
    }
    switch (this.phase) {
      case 'enter': {
        const inside = { x: rand(-0.3, 0.3), z: -4.3 };
        if (this.t < dt * 1.5) c.goTo({ x: 0, z: -4.3 });
        if (g.store.door.locked && c.pos.z < -5 && !c.canReach(inside)) {
          c.goTo(OUTSIDE);
          this.go('locked');
        } else if (c.pos.z > -4.75) {
          g.sfx.chime({ x: 0, y: 2.2, z: -4.8 }, g.store.creep);
          this.startShopping();
        } else if (this.t > 45) this.giveUp();
        break;
      }
      case 'locked':
        this.atLockedDoor(dt);
        break;
      case 'browse':
        this.browse(dt);
        break;
      case 'queue': {
        const i = g.director.queue.indexOf(this);
        const q = QUEUE[clamp(i, 0, QUEUE.length - 1)];
        c.goTo(q);
        c.face = c.near(q, 0.3) ? { x: 0, y: 0, z: 3 } : null;
        // With something hostile about, nobody holds out for the exact spot.
        const melee = g.cast.monsters.length > 0;
        if (i === 0) this.stuck += dt;
        // Whoever is behind goes round if the front of the queue cannot get there.
        if (i === 0 && this.stuck > 5 && !c.near(q, 0.9) && g.director.overtake(this)) this.stuck = 0;
        // Close enough will do if there is a fridge lying on the spot.
        if (i === 0 && (c.near(q, 0.22) || ((melee || this.stuck > 7) && c.near(q, 0.9)))) this.arrive();
        else if (this.stuck > 25) this.giveUp();
        else if (c.near(q, 0.4)) this.chatter(dt, 0.5);
        break;
      }
      case 'wait':
        this.wait(dt);
        break;
      case 'pay':
        c.face = g.player.pos;
        if (this.t > 1.9) this.leave();
        break;
      case 'slip':
        this.slip();
        break;
      case 'leave':
        this.walkOut(dt);
        break;
      case 'fight':
        this.fight!.think(dt);
        // People cool off eventually. They will still tell everyone.
        if (g.time - c.lastHurt > 26 && this.fight!.age > 26 && !c.busy) {
          this.fight!.drop();
          c.say('You are BANNED. From ME.', { mood: 'angry' });
          c.stance = this.v.person?.stance ?? 'normal';
          this.leave();
        }
        break;
    }
  }

  // ---- Shopping ----
  private startShopping() {
    for (let i = 0; i < this.v.products; i++) this.shopping.push(null);
    if (this.shopping.length) this.nextItem();
    else this.enqueue();
  }
  private target: Item | null = null;
  private stand: Pt = { x: 0, z: 0 };
  private nextItem() {
    if (!this.shopping.length) {
      this.enqueue();
      return;
    }
    this.shopping.pop();
    const it = g.items.findProduct(pick(Object.keys(DEFS).filter((k) => DEFS[k].price !== undefined)));
    if (!it) {
      this.c.say('Your shelves are... on the floor.');
      this.shopping = [];
      this.enqueue();
      return;
    }
    it.brought = true;
    this.target = it;
    const gd = GONDOLAS.find((r) => Math.abs(it.pos.x - r.x) < 0.42 && Math.abs(it.pos.z - r.z) < 1.2);
    if (it.pos.x < -4.7) this.stand = { x: it.pos.x + 0.78, z: it.pos.z };
    else if (gd && it.pos.y > 0.15) this.stand = { x: gd.x + Math.sign(it.pos.x - gd.x || 1) * 0.72, z: it.pos.z };
    else this.stand = { x: it.pos.x, z: it.pos.z + 0.3 };
    this.go('browse');
    this.stopT = 0;
  }
  private browse(dt: number) {
    const { c } = this;
    const it = this.target;
    if (!it || it.gone || it.held) {
      if (it && !it.gone) {
        it.brought = false;
        c.say('Hey, I was going to buy that.');
      }
      this.target = null;
      this.nextItem();
      return;
    }
    c.goTo(this.stand);
    if (!c.near(this.stand, 0.35) && this.t < 9) return;
    c.face = it.pos;
    this.stopT += dt;
    if (this.stopT < dt * 1.5) c.play('reach');
    if (this.stopT > 0.5) {
      g.items.setHeld(it, null);
      c.give(it, this.bag.length % 2 === 1);
      this.bag.push(it);
      this.target = null;
      c.face = null;
      if (c.stance === 'normal') c.stance = 'carry';
      this.nextItem();
    }
  }
  private enqueue() {
    g.director.queue.push(this);
    this.go('queue');
  }

  // ---- At the counter ----
  private arrive() {
    const { c } = this;
    c.stance = this.v.person?.stance ?? 'normal';
    c.play('reach');
    this.brought = this.bag;
    this.bag = [];
    const n = this.brought.length;
    this.brought.forEach((it, i) => {
      const x = SPOT.drop.x - 0.1 + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.36);
      g.items.release(it, { x, y: TOP + halfH(it.def) + 0.05, z: SPOT.drop.z + (i % 2) * 0.1 });
      it.brought = true;
    });
    this.order.products = this.brought.map((i) => i.def.id);
    g.stations.resetSale();
    g.director.current = this;
    if (this.obvious) c.say(pick(this.v.disguise!.greet));
    else if (this.v.grudge) this.say('grudge');
    else this.say('greet');
    this.go('wait');
  }

  private wait(dt: number) {
    const { c } = this;
    c.face = g.player.pos;
    c.goTo(QUEUE[0]);
    if (this.asked === 0 && this.t > 1.2 && !c.talking) {
      this.asked = 1;
      this.stopT = this.t + 0.7;
    }
    if (this.asked === 1 && this.t > this.stopT) {
      this.asked = 2;
      c.say(askFor(this.who, this.order));
      if (this.order.food.length) c.play('point');
    }
    const secs = (this.who?.patience ?? 95) * (this.v.patienceMul ?? 1) * (1 + this.order.food.length * 0.4);
    if (this.asked === 2) this.patience -= dt / secs;
    if (this.patience < 0.3 && c.mood === 'calm' && !this.v.disguise) {
      c.mood = 'angry';
      c.play('fist');
    }
    g.stations.setOrder({ name: c.name, order: this.order, patience: this.patience });

    if (this.v.disguise) {
      // The mask slips a little more each time.
      this.slipT -= dt;
      if (this.slipT <= 0 && !c.talking) {
        this.slipT = rand(5, 9);
        this.slipped++;
        if (!this.obvious) {
          // One small twitch, if anybody happens to be looking.
          c.play('twitch');
          this.say('wait');
          return;
        }
        c.play(this.slipped % 2 ? 'twitch' : 'headspin');
        g.store.flicker(0.5);
        g.sfx.buzz(c.pos);
        c.say(pick(this.v.disguise.slip), { mood: this.slipped > 1 ? 'wrong' : 'calm' });
      }
      if (this.t > this.fuse) this.expose();
      return;
    }
    this.chatter(dt, 1);
    if (this.patience <= 0) {
      if (this.v.person?.kind === 'rude' && chance(0.6)) this.sweep();
      this.giveUp();
    }
  }
  private stuck = 0;
  private giveUp() {
    this.say('walkout', 'angry');
    if (!this.v.disguise) g.director.walkout();
    this.leave();
  }
  private chatter(dt: number, k: number) {
    this.idle -= dt * k;
    if (this.idle > 0 || this.c.talking) return;
    this.idle = rand(10, 18);
    if (!this.v.disguise) this.say('wait');
  }
  /** Knock whatever is on the counter off it, on principle. */
  private sweep() {
    this.c.play('hook');
    for (const it of this.brought) if (!it.gone && it.ent) it.ent.body.setLinvel({ x: rand(-3, 3), y: rand(2, 4), z: rand(1, 4) }, true);
  }

  /** The player rang the bell. Returns a verdict, or null if they are not done yet. */
  ring(): Verdict | null {
    const { c } = this;
    if (this.phase !== 'wait' || this.asked < 1) return null;
    const plates = g.items.inZone(SPOT.serve).filter((i) => !i.brought && !i.def.grip && i.def.id !== 'cash' && i.def.id !== 'radio' && i.def.id !== 'trash');
    if (this.order.food.length && !plates.length && g.time - this.bellNag > 7) {
      this.bellNag = g.time;
      c.say(this.obvious ? 'WHERE IS THE FOOD PART.' : pick(['Where is my food, though?', 'Nice bell. Is that my dinner?', 'I still need the food part.']));
      return null;
    }
    // What got smashed before it was rung up is nobody's fault, officially: not charged for, and not missed.
    const wrecked = this.brought.filter((i) => i.gone && i.scannedAt < 0).map((i) => i.def.id);
    const products = this.order.products.filter((id) => {
      const k = wrecked.indexOf(id);
      if (k >= 0) wrecked.splice(k, 1);
      return k < 0;
    });
    const v = judge(this.order, products, g.stations.scans, plates.map((i) => g.items.parts(i)), this.patience);
    const parting = v.remarks.filter((r) => REMARKS[r].length);
    for (const i of [...plates, ...this.brought]) {
      if (i.gone) continue;
      g.fx.emit('dust', i.pos, 3, 0xffffff, 0.5);
      g.player.dropItem(i);
      g.items.remove(i);
    }
    g.sfx.pop(c.pos);
    this.brought = [];
    g.stations.resetSale();
    g.stations.setOrder(null);
    if (this.v.disguise) {
      if (!this.obvious) c.say(pick(['Thank you. I am still hungry.', 'Lovely. Now the other thing I came for.']), { mood: 'wrong' });
      else c.say(pick(['THANK YOU. I AM STILL HUNGRY.', 'THAT WAS THE APPETISER.', 'NOW. THE OTHER THING. THAT I CAME FOR.']), { mood: 'wrong' });
      this.fuse = 0;
      this.go('slip');
      return v;
    }
    if (plates.length || this.order.products.length) c.give(g.items.spawn('bag', c.pos));
    c.expr = v.score >= 60 ? 'happy' : 'angry';
    c.mood = v.score < 40 ? 'angry' : 'calm';
    if (v.remarks.includes('perfect') && chance(0.75)) this.say('happy');
    else if (parting.length && chance(0.8)) c.say(pick(REMARKS[pick(parting)]));
    else this.say(v.score >= 70 ? 'happy' : v.score >= 40 ? 'meh' : 'bad');
    c.play(v.score >= 70 ? 'wave' : v.score >= 40 ? 'shrug' : 'fist');
    this.go('pay');
    this.done = true;
    // Money is thrown at you, not handed over.
    const total = v.bill + v.tip;
    const n = total > 9 ? 3 : total > 4 ? 2 : 1;
    if (total > 0)
      for (let i = 0; i < n; i++) {
        const cash = g.items.spawn('cash', { x: 0.1 + i * 0.05, y: TOP + 0.35 + i * 0.04, z: 1.25 }, { vel: { x: rand(0.2, 0.8), y: 0.9, z: rand(0.7, 1.3) } });
        cash.value = total / n;
      }
    g.stations.openDrawer();
    return v;
  }

  // ---- Leaving ----
  leave() {
    if (this.phase === 'leave') return;
    this.unhand();
    this.done = true;
    g.director.unqueue(this);
    this.c.face = null;
    this.c.walkMul = this.c.mood === 'angry' ? 1.35 : 1;
    this.go('leave');
  }
  private walkOut(dt: number) {
    const { c } = this;
    const away = { x: this.exitSide * 8.5, z: -12.5 };
    if (c.inPit && !c.busy) {
      c.jump({ x: clamp(c.pos.x, -1.8, 1.8), z: 0.8 });
      return;
    }
    if (g.store.door.locked && c.pos.z > -5) {
      c.goTo({ x: 0, z: -4.5 });
      if (c.near({ x: 0, z: -4.5 }, 0.6)) {
        this.knock += dt;
        if (this.knock > 3 && this.knock - dt <= 3) c.say('Um. The door. It is... Are you KEEPING me?');
        if (this.knock > 8) {
          g.stations.toggleLock(false);
          this.knock = 0;
        }
      }
      return;
    }
    c.goTo(away);
    if (c.near(away, 1.2) || c.pos.z < -12 || this.t > 40) {
      for (const i of this.bag) g.items.remove(i);
      c.dispose();
    }
  }
  private atLockedDoor(dt: number) {
    const { c } = this;
    c.goTo(OUTSIDE);
    if (!g.store.door.locked) {
      c.walkMul = 1;
      this.go('enter');
      return;
    }
    if (!c.near(OUTSIDE, 1.6)) return;
    c.goTo({ x: 0, z: -5.45 });
    c.face = { x: 0, y: 1, z: -4 };
    this.knock += dt;
    if (this.knock > 1.6) {
      this.knock = 0;
      c.play('jab');
      g.sfx.clack({ x: 0, y: 1.3, z: -5 }, 9, true);
      g.sfx.buzz({ x: 0, y: 1.3, z: -5 });
      if (!c.talking) c.say(this.obvious ? pick(['OPEN. I HAVE A MOUTH TO FEED. IT IS THIS ONE.', 'THE DOOR IS IN MY WAY. SO ARE THE WALLS.', 'LET ME IN. I AM COLD LIKE A PERSON.']) : pick(['Hello? The sign says OPEN.', 'I can SEE you.', 'Is this about last time?']), { mood: this.obvious ? 'wrong' : 'calm' });
    }
    if (this.t > (this.v.disguise ? 11 : 20)) {
      if (this.v.disguise) {
        if (chance(0.55)) {
          c.say('FINE. I WILL EAT ELSEWHERE.', { mood: 'wrong' });
          g.director.turnedAway();
          this.leave();
        } else this.v.reveal!(c, false);
      } else {
        this.say('walkout');
        g.director.walkout();
        this.leave();
      }
    }
  }

  // ---- Not a person ----
  /** Drop the act. */
  expose(caught = false) {
    if (!this.v.disguise || this.phase === 'slip') return;
    this.caught = caught;
    if (caught && !this.obvious) g.director.caught();
    this.c.play('twitch');
    this.go('slip');
  }
  lastStand() {
    const { c } = this;
    if (!this.v.disguise) return false;
    this.unhand();
    g.director.unqueue(this);
    this.v.reveal!(c, false);
    c.knockDown(1.4);
    return true;
  }
  private slip() {
    const { c } = this;
    c.face = g.player.pos;
    if (!c.busy) c.play('twitch');
    if (Math.floor(this.t * 5) !== Math.floor((this.t - g.dt) * 5)) g.store.flicker(0.25);
    // Seen through, it dithers. Left to choose its moment, it does not.
    const ambush = !this.obvious && !this.caught;
    if (this.t > (ambush ? 0.9 : 2.1)) {
      this.unhand();
      g.director.unqueue(this);
      this.v.reveal!(c, ambush);
    }
  }
  scanned() {
    if (this.v.disguise) {
      this.c.say(pick(['PUT THAT AWAY.', 'IT IS LYING. SCAN ME AGAIN. DO NOT SCAN ME AGAIN.']), { mood: 'wrong' });
      this.expose(true);
    } else {
      // Pointing it at everybody is one way to play. It is not a free one.
      this.patience -= 0.12;
      if (!this.c.talking) this.c.say(pick(['Did you just price-check me?', 'Beep yourself.', 'Rude. How much, though?']));
    }
  }

  /** Let go of everything being carried. */
  private unhand() {
    for (const it of [...this.bag, this.target]) {
      if (!it || it.gone) continue;
      it.brought = false;
      if (it.carrier) g.items.release(it, it.pos.clone());
    }
    for (const it of this.brought) it.brought = false;
    this.bag = [];
    this.target = null;
  }

  // ---- Being hit ----
  hurt(_dmg: number, src: HitSource) {
    const { c } = this;
    if (src === 'world') return;
    if (this.v.disguise) {
      if (this.phase === 'slip') return;
      c.say(this.obvious ? 'OW. I MEAN. OUCH. AS PEOPLE SAY.' : 'Ow! That was... correct.', { mood: 'wrong' });
      this.expose(true);
      return;
    }
    if (this.phase === 'fight') {
      if (!c.talking && chance(0.3)) this.say('taunt', 'angry');
      return;
    }
    // One tin that catches the chest and then the chin is still one tin.
    if (src === 'item' && g.time - this.itemT < 0.6) return;
    if (src === 'item') this.itemT = g.time;
    this.hits++;
    this.unhand();
    this.patience -= 0.12;
    c.expr = 'angry';
    if (this.hits >= 4 || c.hp < c.maxHp * 0.42) this.snap();
    else {
      c.mood = this.hits > 1 ? 'angry' : 'calm';
      this.say(this.hits === 1 ? 'ow' : 'stop', 'angry');
      if (this.hits > 1) c.play('point');
    }
  }
  /** Enough is enough. */
  private snap() {
    const { c } = this;
    const p = this.v.person!;
    g.director.unqueue(this);
    if (g.director.current === this) g.stations.setOrder(null);
    this.say('fight', 'angry');
    c.mood = 'angry';
    c.stance = 'fight';
    c.walkMul = 1.35;
    this.fight = new Fight(c, {
      dmg: p.kind === 'old' ? 6 : 8,
      moves: ['jab', 'hook', 'jab'],
      cooldown: p.kind === 'old' ? 1.7 : 1.25,
      vaultAfter: 4.5,
      vaults: p.vaults,
      throws: 0.55,
      taunts: () => pick(linesOf(p, 'taunt')),
    });
    this.go('fight');
    g.director.brawl(p);
  }
  grabbed() {
    this.fight?.drop();
    if (this.v.disguise) {
      this.expose();
      return;
    }
    if (g.time - this.grabNag < 2.5) return;
    this.grabNag = g.time;
    this.unhand();
    this.c.say(pick(PUT_DOWN), { mood: 'angry' });
    this.hits++;
    if (this.phase !== 'fight' && this.hits >= 5) this.snap();
  }
  sauced(id: string) {
    if (this.c.talking || this.c.out) return;
    this.c.say(this.v.disguise ? 'YES. SEASON ME. I MEAN. NO.' : pick([`Is that ${id}? Is that ${id} ON me?`, 'I am a CUSTOMER, not a side dish!', 'This was CLEAN. Relatively.']), { mood: 'angry' });
    if (!this.v.disguise) this.patience -= 0.08;
  }
  /** Something violent just happened to somebody else. */
  witness() {
    if (this.v.disguise || this.c.talking || this.phase === 'fight' || g.time - this.witnessT < 9 || chance(0.35)) return;
    this.witnessT = g.time;
    this.say('witness');
  }
  out() {
    this.fight?.drop();
    this.unhand();
    if (g.director.current === this) g.stations.setOrder(null);
    g.director.unqueue(this);
    if (this.v.person && !this.v.disguise) g.director.humanOut(this.v.person, this.c, this.done);
  }
}
