import type { Look } from '../chars/look';
import type { Stance } from '../chars/pose';

export type Kind = 'rude' | 'old' | 'dim' | 'normal';
export interface Lines {
  greet: string[];
  wait: string[];
  happy: string[];
  meh: string[];
  bad: string[];
  /** First smack, then being told to stop, then the line before they swing. */
  ow: string[];
  stop: string[];
  fight: string[];
  taunt: string[];
  /** Said on a later night if you knocked them out before. */
  grudge: string[];
  walkout: string[];
  witness: string[];
}
export interface Person {
  id: string;
  name: string;
  kind: Kind;
  look: Look;
  pitch: number;
  speed: number;
  hp: number;
  stance: Stance;
  /** Seconds of waiting before they walk out. */
  patience: number;
  vaults: boolean;
  lines: Partial<Lines>;
}

/** Fallbacks by temperament. A person's own lines are used first. */
export const POOL: Record<Kind, Lines> = {
  rude: {
    greet: ['Finally. Are you the ONLY one working?', 'I have been standing here for a full four seconds.', 'Chop chop, apron.'],
    wait: ['Is this your first day, or your last?', 'I could have grown this by now.', 'Tick. Tock.', 'I know the owner, you know.', 'Do you need me to come back there and do it?'],
    happy: ['Hmph. Acceptable. I will still be leaving a review.', 'Well. Even a stopped clock.'],
    meh: ['Two stars. The second one is for the door.', 'I have had better from a vending machine.'],
    bad: ['What IS this? What are YOU?', 'I would like to speak to literally anyone else.', 'I am going to describe this to my therapist.'],
    ow: ['EXCUSE me?!', 'Did you just TOUCH me?', 'Oh, that is going in the review.'],
    stop: ['Stop that! I will have your JOB. You can HAVE my job!', 'Hit me one more time. I DARE you.', 'Is this how you treat a REWARDS MEMBER?'],
    fight: ['THAT IS IT. Hold my purse. I have no purse. HOLD NOTHING.', 'I did not want to speak to the manager. I wanted THIS.'],
    taunt: ['I took ONE kickboxing class!', 'Come here and be managed!', 'I want a REFUND and your TEETH!'],
    grudge: ['You. From last time. My lawyer says hello.', 'Oh good, the violent one is on tonight.'],
    walkout: ['Unbelievable. I am leaving, and I am taking my aura with me.', 'I will be back. Out of spite.'],
    witness: ['Honestly? Best service I have seen in here.', 'I am filming this.'],
  },
  old: {
    greet: ['Hello, dear. Are you the pharmacist?', 'In my day this was a swamp. A better swamp.', 'Speak up! I did not say anything yet, but speak up!'],
    wait: ['I have nowhere to be. Ever again, probably.', 'My hip says rain. My other hip says murder.', 'Did I tell you about the war? I was not in it.', 'Take your time, dear. I have about nine years.'],
    happy: ['Oh, how lovely. Here is a shiny nickel. And some real money.', 'You are a good egg. I used to eat eggs.'],
    meh: ['Well, it is warm. Or I am having an episode.', 'It will do. Most things do.'],
    bad: ['I have eaten in three wars and this is the worst thing yet.', 'Did you make this with your feet, dear?'],
    ow: ['Oof! There goes the good hip!', 'Oh! Is it that kind of shop now?'],
    stop: ['Now you stop that or I will tell your grandmother.', 'I have buried four husbands, sunshine. Knock it off.'],
    fight: ['Right. Hold my teeth.', 'I boxed for the navy. I was the bag. I LEARNED THINGS.'],
    taunt: ['I am made of gristle and spite!', 'You hit like the metric system!', 'Come closer. I cannot see you.'],
    grudge: ['Have we met? My jaw thinks we have met.', 'You are that lovely youngster who knocked me out!'],
    walkout: ['I will be off, then. Before I expire. Like your milk.'],
    witness: ['Ooh, wrestling is on.', 'Hit him with the chair, dear!'],
  },
  dim: {
    greet: ['Yo, is this the store?', 'Do you guys sell, like, food? Or is it all fake?', 'Hi, welcome to... wait. You say it.'],
    wait: ['Whoa. Ceiling.', 'Is it one of those stores where you pay?', 'Do fish know it is Tuesday?', 'I forgot what I ordered but I am excited.'],
    happy: ['BRO. You are, like, a wizard of selling.', 'Dude. Five stars. How many stars are there?'],
    meh: ['I think this is what I asked for? I was not listening.', 'Is it supposed to be that shape?'],
    bad: ['Bro. My tongue is scared.', 'I am gonna eat it, but I want you to know I am sad.'],
    ow: ['Ow! Is that how you scan people?', 'Whoa, are we wrestling?'],
    stop: ['Bro, stop, that is my whole face.', 'Okay, okay! I will pay! I think I already paid!'],
    fight: ['Alright. ALRIGHT. My cousin is a karate.', 'I am gonna do the thing from the movie!'],
    taunt: ['I am all elbows, bro!', 'My punches have free shipping!', 'Is this my left or your right?'],
    grudge: ['Yo! You are the guy from my concussion!', 'Hey, last time I was here I had a great nap.'],
    walkout: ['I gotta go. I left my car. Anywhere.'],
    witness: ['Yo, is this a promotion?', 'WORLD STAR. Wait, wrong decade.'],
  },
  normal: {
    greet: ['Hey, long night?', 'Evening. Just these, thanks.', 'Hi! Sorry, I know it is late.'],
    wait: ['No rush.', 'Did the lights just do something?', 'Is that smell the grill or you?', 'I like your apron.'],
    happy: ['Perfect. Seriously, thank you.', 'You just saved my entire night.'],
    meh: ['Uh. Close enough. Have a good one.', 'I am going to choose to find this charming.'],
    bad: ['I am... not going to eat this, but I respect the attempt.', 'Should I call someone? For you?'],
    ow: ['Ow! What the hell?', 'Hey! I was being NICE to you!'],
    stop: ['Seriously, quit it. I have work in the morning.', 'Dude. STOP. There are cameras in here.'],
    fight: ['You know what? Fine. I have had a week.', 'Okay. Therapy can wait.'],
    taunt: ['I file taxes harder than you hit!', 'This is for every unpaid internship!'],
    grudge: ['Please do not hit me this time. I brought exact change.', 'I came back because everything else is closed. We both know it.'],
    walkout: ['I have to get up in four hours. Sorry.'],
    witness: ['Nope. Did not see it. Was not here.', 'I am just going to look at the gum.'],
  },
};

const P = (p: Person) => p;
export const PEOPLE: Person[] = [
  P({ id: 'priya', name: 'PRIYA', kind: 'normal', pitch: 1.55, speed: 1.25, hp: 62, stance: 'normal', patience: 95, vaults: true, look: { outfit: 'scrubs', skin: 0xa8693f, shirt: 0x3f8fa8, pants: 0x2b3550, hair: 'bun', hairColor: 0x1b1214, scale: 0.98, tag: true, apron: undefined, lipstick: true }, lines: { greet: ['Hey. Twelve-hour shift at the hospital. I need sugar and silence.', 'You look how I feel.'], happy: ['Marry me. Or just keep making food. Either.'], stop: ['I am a NURSE. I know which bones do NOT grow back.'], fight: ['Good news: I can also treat what I am about to do to you.'] } }),
  P({ id: 'marcus', name: 'MARCUS', kind: 'normal', pitch: 0.85, speed: 1.15, hp: 80, stance: 'normal', patience: 90, vaults: true, look: { outfit: 'hivis', beard: true, skin: 0x6b4128, shirt: 0xd9772e, sleeve: 0x2f353a, longSleeve: true, pants: 0x3a3f46, shoes: 0xb8863a, hair: 'beanie', hairColor: 0x30505a, girth: 1.15, scale: 1.05 }, lines: { greet: ['Road crew. We dig holes, we fill holes. What is hot?', 'Back again. The hole is bigger.'], wait: ['You ever dig a hole and hear it say your name?', 'There is something under Route 9. Anyway. How are you?'] } }),
  P({ id: 'brenda', name: 'BRENDA', kind: 'rude', pitch: 1.7, speed: 1.35, hp: 66, stance: 'angry', patience: 60, vaults: true, look: { outfit: 'blouse', skin: 0xe8b796, shirt: 0xc2376e, pants: 0xe9e2d2, shoes: 0xb52a4a, hair: 'bob', hairColor: 0xe6c25a, lipstick: true, scale: 0.97, girth: 1.05 }, lines: { greet: ['I have a coupon. It is expired. We both know how this ends.', 'You. Apron. I need a manager and a snack.', 'I am going to need you to smile while you do that.'], fight: ['I have ended RESTAURANTS.'] } }),
  P({ id: 'chad', name: 'CHAD', kind: 'rude', pitch: 0.95, speed: 1.4, hp: 82, stance: 'normal', patience: 55, vaults: true, look: { outfit: 'polo', trim: 0xffffff, skin: 0xd99c74, shirt: 0x8fd0e8, pants: 0xc9b48a, hair: 'short', hairColor: 0x8a5a2a, girth: 1.2, scale: 1.07, tie: undefined }, lines: { greet: ['I am double-parked and triple-important.', 'Boss man! Champ! Chief! Quickly!'], stop: ['Do you know who my DAD is? I do not! It is COMPLICATED!'], taunt: ['I peaked in high school and I am PEAKING NOW!'] } }),
  P({ id: 'linda', name: 'LINDA', kind: 'rude', pitch: 1.4, speed: 1.1, hp: 60, stance: 'angry', patience: 65, vaults: false, look: { outfit: 'floral', trim: 0xe6b8f0, skin: 0xc98d68, shirt: 0x6a4fa0, coat: 0x4a3a6e, pants: 0x20242c, hair: 'curly', hairColor: 0x7a2a1c, glasses: true, lipstick: true }, lines: { greet: ['I run the neighbourhood group. All of this is going in the neighbourhood group.', 'Your sign has a flicker. I timed it. It spells something.'] } }),
  P({ id: 'gertrude', name: 'GERTRUDE', kind: 'old', pitch: 1.5, speed: 0.55, hp: 54, stance: 'old', patience: 150, vaults: false, look: { outfit: 'floral', trim: 0xf0e2f4, skin: 0xe3bfa6, shirt: 0x9a7fb8, longSleeve: true, coat: 0x7a5f98, pants: 0x4a4458, hair: 'bun', hairColor: 0xe2dfe6, old: true, glasses: true, scale: 0.87 }, lines: { greet: ['Hello, Kevin.', 'Kevin! You have grown. Outward.', 'It is me, Kevin. Your nana. Probably.'], happy: ['Thank you, Kevin. You were always my third favourite.'], stop: ['KEVIN. I will write you OUT of the will.'], fight: ['I brought you into this world, KEVIN. Statistically.'] } }),
  P({ id: 'abernathy', name: 'MR ABERNATHY', kind: 'old', pitch: 0.8, speed: 0.6, hp: 58, stance: 'old', patience: 140, vaults: false, look: { outfit: 'cardigan', trim: 0xe8e2cc, skin: 0xd9ab8c, shirt: 0x6e7a4a, longSleeve: true, pants: 0x5a4a38, hair: 'bald', hairColor: 0xdedad0, old: true, moustache: true, scale: 0.93, belly: 0.5 }, lines: { greet: ['I bought this land in 1961. It was cursed then, too.', 'How much for the whole shelf?'], wait: ['There was a fella ran this place before you. And one before him. Same night, different fellas.', 'They built this store on a Tuesday. You never build on a Tuesday.'] } }),
  P({ id: 'tanner', name: 'TANNER', kind: 'dim', pitch: 1.15, speed: 1.05, hp: 60, stance: 'normal', patience: 110, vaults: true, look: { outfit: 'tee', trim: 0xf2e04a, skin: 0xe0ac86, shirt: 0x5fae4a, pants: 0x3f5f8a, hair: 'fringe', hairColor: 0xd9a441, limb: 1.04 }, lines: { greet: ['Do you have the one that is, like, the thing?', 'I have eight dollars and a dream. The dream is nachos.', 'Are you open? What about emotionally?'] } }),
  P({ id: 'kyle', name: 'KYLE', kind: 'dim', pitch: 1.3, speed: 1.35, hp: 58, stance: 'normal', patience: 80, vaults: true, look: { outfit: 'hoodie', trim: 0xa8e818, skin: 0xf0c4a4, shirt: 0x15181c, pants: 0x20242a, hair: 'cap', hairColor: 0xa8d818, limb: 1.05, girth: 0.88 }, lines: { greet: ['Bro. BRO. Do you have the green one.', 'I have had nine energy drinks. I can hear the fridge thinking.'], ow: ['BRO. That one kinda woke me up.'], stop: ['Bro I will punch your DRYWALL.'], fight: ['MONSTER MODE. LEGALLY DISTINCT MONSTER MODE.'] } }),
  P({ id: 'doug', name: 'BIG DOUG', kind: 'dim', pitch: 0.62, speed: 0.85, hp: 110, stance: 'normal', patience: 120, vaults: false, look: { outfit: 'flannel', trim: 0xf0c890, skin: 0xd99a80, shirt: 0xb8452e, pants: 0x3a4a5e, hair: 'short', hairColor: 0x4a2f1c, moustache: true, girth: 1.45, belly: 1, scale: 1.1 }, lines: { greet: ['I am here for the food. All of the food.', 'My wife says I cannot come here. So. Two of everything.'], ow: ['Heh. That tickled a bit of me.'], taunt: ['I am MOSTLY LASAGNE!'] } }),
  P({ id: 'zeke', name: 'ZEKE', kind: 'dim', pitch: 1.0, speed: 1.0, hp: 62, stance: 'normal', patience: 100, vaults: true, look: { outfit: 'tee', trim: 0x9fe86a, beard: true, skin: 0xcf9a78, shirt: 0x4a5a3a, coat: 0x5a5a40, pants: 0x3a362c, hair: 'long', hairColor: 0x5a4030, glasses: true, girth: 0.92 }, lines: { greet: ['Blink twice if they are listening.', 'Do not scan me. They already scanned me.', 'The clock stops at one. Ask yourself who winds it.'], wait: ['Notice nobody ever restocks. Yet: stock.', 'The scan gun knows. Point it at their FACES, man.'], happy: ['You are one of the real ones. I checked.'] } }),
  P({ id: 'rosa', name: 'ROSA', kind: 'normal', pitch: 1.35, speed: 1.1, hp: 64, stance: 'normal', patience: 100, vaults: true, look: { outfit: 'jersey', trim: 0x7a2f3a, skin: 0xb97a50, shirt: 0xf2c230, pants: 0x5a2f3a, hair: 'long', hairColor: 0x231614, lipstick: true, scale: 0.95 }, lines: { greet: ['Hi! My cab is running. The meter is also running. Ironic.', 'You would not believe who I just drove here. They had no reflection.'] } }),
];
/** Nobody in particular. Real customers and the better impostors are both drawn from here, so a new face proves nothing. */
export const STRANGERS: Person[] = [
  P({ id: 'nadia', name: 'NADIA', kind: 'normal', pitch: 1.45, speed: 1.15, hp: 62, stance: 'normal', patience: 95, vaults: true, look: { outfit: 'knit', trim: 0xd8a0b8, skin: 0xc78f66, shirt: 0x7a3f5a, longSleeve: true, pants: 0x2c3140, hair: 'long', hairColor: 0x1d1512 }, lines: { greet: ['Hi. Just passing through.', 'Is it always this quiet?'] } }),
  P({ id: 'omar', name: 'OMAR', kind: 'normal', pitch: 0.9, speed: 1.1, hp: 74, stance: 'normal', patience: 95, vaults: true, look: { outfit: 'polo', trim: 0xd8d2a8, skin: 0x9a6a44, shirt: 0x3f6f5a, pants: 0x3a3a42, hair: 'short', hairColor: 0x17120f, moustache: true }, lines: { greet: ['Evening. Long drive ahead.', 'My phone says it is one. It has said that for a while.'] } }),
  P({ id: 'phil', name: 'PHIL', kind: 'rude', pitch: 0.8, speed: 1.1, hp: 70, stance: 'normal', patience: 65, vaults: true, look: { outfit: 'shirt', skin: 0xe0b090, shirt: 0xd8d2c0, tie: 0x3a4a7a, pants: 0x2a2e38, hair: 'bald', hairColor: 0x6a5040, glasses: true, belly: 0.4 }, lines: { greet: ['I have a conference call in six hours.', 'Quickly, please. I bill by the quarter-hour.'] } }),
  P({ id: 'wendy', name: 'WENDY', kind: 'dim', pitch: 1.6, speed: 1.05, hp: 58, stance: 'normal', patience: 105, vaults: true, look: { outfit: 'stripes', trim: 0xfff2f4, skin: 0xf0c8ae, shirt: 0xe89ab0, pants: 0x4a6a9a, hair: 'curly', hairColor: 0xc46a2a, scale: 0.94 }, lines: { greet: ['Hi! I have never been in here before. I think.', 'Ooh, it is bright in here.'] } }),
  P({ id: 'earl', name: 'EARL', kind: 'old', pitch: 0.75, speed: 0.65, hp: 58, stance: 'old', patience: 140, vaults: false, look: { outfit: 'flannel', trim: 0xd8c08a, beard: true, skin: 0xd8a888, shirt: 0x8a4a3a, longSleeve: true, pants: 0x4a4a4a, hair: 'cap', hairColor: 0x3a5a3a, old: true, scale: 0.95 }, lines: { greet: ['Evening. Knees brought me in.', 'I used to deliver here. Different door.'] } }),
  P({ id: 'tess', name: 'TESS', kind: 'normal', pitch: 1.5, speed: 1.3, hp: 60, stance: 'normal', patience: 85, vaults: true, look: { outfit: 'jersey', trim: 0x30343a, skin: 0x74492e, shirt: 0xe0d04a, pants: 0x30343a, shoes: 0xe8e8e8, hair: 'bun', hairColor: 0x120d0b }, lines: { greet: ['Hey. Night run. Literally, I run.', 'Do not mind me, I am mostly sweat.'] } }),
  P({ id: 'gus', name: 'GUS', kind: 'dim', pitch: 0.85, speed: 0.95, hp: 80, stance: 'normal', patience: 110, vaults: true, look: { outfit: 'flannel', trim: 0xb8c8e0, beard: true, skin: 0xdca080, shirt: 0x4a5f8a, pants: 0x5a4a3a, hair: 'beanie', hairColor: 0x8a2f2a, girth: 1.2, belly: 0.5 }, lines: { greet: ['Hey. I think I left my truck on.', 'Whatever you had last time. I was not here last time.'] } }),
  P({ id: 'carol', name: 'CAROL', kind: 'rude', pitch: 1.55, speed: 1.15, hp: 62, stance: 'angry', patience: 65, vaults: false, look: { outfit: 'blouse', skin: 0xecc0a0, shirt: 0x3a8a7a, coat: 0x2a5a54, pants: 0xb8a888, hair: 'bob', hairColor: 0x9a4a2a, lipstick: true }, lines: { greet: ['Your car park is a disgrace.', 'I was told there would be parking validation.'] } }),
];
export const byId = (id: string) => [...PEOPLE, ...STRANGERS].find((p) => p.id === id)!;
export const linesOf = (p: Person, k: keyof Lines): string[] => {
  const own = p.lines[k];
  // Mostly their own voice, with some of the shared pool mixed in for variety.
  return own ? (Math.random() < 0.8 ? own : POOL[p.kind][k]) : POOL[p.kind][k];
};
