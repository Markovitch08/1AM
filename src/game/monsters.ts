import type { Look } from '../chars/look';
import type { Act, Stance } from '../chars/pose';
import type { Person } from './people';

export type MonsterId = 'ghoul' | 'ghost' | 'long' | 'trench' | 'gremlin' | 'copycat' | 'boss';
export interface Monster {
  id: MonsterId;
  title: string;
  /** Shown as a caption the first time you meet one. */
  tip: string;
  look: Look;
  hp: number;
  speed: number;
  dmg: number;
  pitch: number;
  stance: Stance;
  moves: Act[];
  /** Seconds between swings, and before it comes over the counter after you. */
  cooldown: number;
  vaultAfter: number;
  /** Odds it lobs something when it cannot reach you. */
  throws: number;
  /** Fights properly: strings of blows, a guard, footwork. How well depends on the night. */
  brawler?: boolean;
  goo: number;
  lines: string[];
  dying: string[];
}

export const MONSTERS: Record<MonsterId, Monster> = {
  ghoul: { id: 'ghoul', title: 'GHOUL', tip: 'Covers its face. Not its stomach.', brawler: true, look: { outfit: 'rags', ooze: 0x9be34a, skin: 0x8fae7a, shirt: 0x4a4436, pants: 0x2f2c28, sleeve: 0x3a362c, hair: 'bald', hairColor: 0x3a3a30, face: 'ghoul', claws: true, limb: 1.1, girth: 0.92, scale: 1.04 }, hp: 78, speed: 1.75, dmg: 12, pitch: 0.55, stance: 'creep', moves: ['jab', 'hook', 'slam'], cooldown: 1.2, vaultAfter: 6, throws: 0.25, goo: 0x9be34a, lines: ['I WAS SO CLOSE TO BEING NORMAL.', 'YOUR MEAT IS ON THE CLOCK.', 'I DID THE VOICE AND EVERYTHING.'], dying: ['tell... my... parole officer...', 'zero... stars...'] },
  ghost: { id: 'ghost', title: 'GHOST', tip: 'Only solid when it glows bright. Wait for it.', look: { outfit: 'sheet', ooze: 0x8fe8ff, skin: 0xd6eef2, shirt: 0xcfe9ef, longSleeve: true, pants: 0xcfe9ef, hair: 'hood', hairColor: 0xbfdfe8, face: 'ghost', ghost: true, scale: 1.02 }, hp: 58, speed: 1.5, dmg: 9, pitch: 1.9, stance: 'float', moves: ['slam', 'jab'], cooldown: 1.6, vaultAfter: 0.5, throws: 0.7, goo: 0x8fe8ff, lines: ['I PAID IN 1974 AND I WANT MY CHANGE.', 'YOU CANNOT FIRE WHAT IS ALREADY DEAD.', 'BOO. SORRY. FORCE OF HABIT.'], dying: ['oh... that is... brighter...'] },
  long: { id: 'long', title: 'THE LONG ONE', tip: 'That counter will not keep it off you.', look: { outfit: 'suit', ooze: 0x7a2fd0, skin: 0xc9c2b8, shirt: 0x17191f, longSleeve: true, pants: 0x101216, hair: 'bald', hairColor: 0x000000, face: 'long', limb: 1.62, girth: 0.72, head: 1.1, scale: 1.02, tie: 0x7a1420, claws: true }, hp: 105, speed: 1.45, dmg: 15, pitch: 0.42, stance: 'long', moves: ['hook', 'slam', 'jab'], cooldown: 1.7, vaultAfter: 5, throws: 0.1, goo: 0x7a2fd0, lines: ['THE CEILING IS LOW. YOU ARE LOWER.', 'I HAVE BEEN OUTSIDE FOR A VERY LONG TIME.', 'BEND. LIKE. ME.'], dying: ['so... short...'] },
  trench: { id: 'trench', title: 'JUST ONE GUY', tip: 'There is more than one guy.', look: { outfit: 'shirt', ooze: 0xb8d838, skin: 0x6f9a4a, shirt: 0xb89a6a, coat: 0xb08d58, pants: 0x4a3a28, hair: 'fedora', hairColor: 0x7a5f3a, face: 'gremlin', girth: 1.05, scale: 1.14 }, hp: 55, speed: 1.3, dmg: 9, pitch: 1.6, stance: 'creep', moves: ['hook', 'jab'], cooldown: 1.4, vaultAfter: 9, throws: 0.6, goo: 0xb8d838, lines: ['WE MEAN. *I* AM VERY ANGRY.', 'WHO SAID THAT? NOT MY STOMACH.'], dying: [''] },
  gremlin: { id: 'gremlin', title: 'GREMLIN', tip: 'Small enough to throw. So throw it.', look: { outfit: 'bare', ooze: 0xb8d838, skin: 0x7fae4a, shirt: 0x7fae4a, pants: 0x5a4630, hair: 'bald', hairColor: 0x000000, face: 'gremlin', scale: 0.5, head: 1.75, limb: 0.95, claws: true }, hp: 16, speed: 2.5, dmg: 5, pitch: 2.5, stance: 'small', moves: ['slam', 'jab'], cooldown: 0.9, vaultAfter: 1.5, throws: 0.5, goo: 0xb8d838, lines: ['MINE!', 'KNEES! KNEES! KNEES!', 'WE WERE A PERSON!'], dying: ['eep'] },
  copycat: { id: 'copycat', title: 'COPYCAT', tip: 'It only moves when you look away.', look: { outfit: 'doll', ooze: 0x3a2a2a, skin: 0xe2dcd2, shirt: 0xcfc6b8, pants: 0xb8ae9e, hair: 'bald', hairColor: 0x888888, face: 'blank' }, hp: 74, speed: 3.4, dmg: 14, pitch: 0.75, stance: 'creep', moves: ['hook', 'slam'], cooldown: 1.1, vaultAfter: 1.5, throws: 0, goo: 0xf2ead8, lines: ['', '', 'hello kevin'], dying: ['was i good at it'] },
  boss: { id: 'boss', title: 'THE REGIONAL MANAGER', tip: 'Use the store. All of it.', look: { outfit: 'shirt', ooze: 0xff7a2a, skin: 0x9a3a34, shirt: 0xe9e4d8, coat: 0x23262e, pants: 0x1a1c22, tie: 0xd8a020, hair: 'short', hairColor: 0x14100e, face: 'boss', horns: true, claws: true, moustache: true, girth: 1.35, scale: 1.42, limb: 1.08 }, hp: 420, speed: 1.55, dmg: 20, pitch: 0.36, stance: 'fight', moves: ['slam', 'hook', 'jab'], cooldown: 1.5, vaultAfter: 4, throws: 0.6, goo: 0xff7a2a, lines: ['YOUR PERFORMANCE REVIEW IS OVERDUE.', 'THIS STORE HAS BEEN OPEN FOR 200 YEARS.', 'WE ARE A FAMILY HERE. I EAT MY FAMILY.', 'SYNERGY!', 'YOU MISSED A SPOT.'], dying: ['i will... circle back... to this...'] },
};

/** What an impostor wears, and how badly it does the voice. */
export interface Disguise {
  name: string;
  look: Look;
  greet: string[];
  slip: string[];
  /** A good one: borrows this person's face, voice and small talk, and never shouts. */
  act?: Person;
}
export const DISGUISES: Disguise[] = [
  { name: 'GREG HUMAN', look: { outfit: 'shirt', skin: 0xcfc0a8, shirt: 0x8a8f72, pants: 0x4a4a4a, hair: 'short', hairColor: 0x2a2420, moustache: true }, greet: ['GOOD EVENING. I TOO AM EMPLOYED.', 'HELLO. I HAVE COME FOR THE FOOD THAT WE ALL EAT.', 'WHAT WEATHER. I FELT IT WITH MY SKIN.'], slip: ['MY WIFE, WHO IS ALSO PRESENT ON EARTH, SAYS HELLO.', 'DO NOT BE ALARMED BY THE NOISE. THAT IS MY KNEE. IT IS MEANT TO SPEAK.', 'IS IT WARM. ARE YOU WARM. HOW WARM.'] },
  { name: 'SUSAN', look: { outfit: 'cardigan', trim: 0xe8dcc8, skin: 0xc7c4b0, shirt: 0x7a4a5a, pants: 0x3a3440, hair: 'bob', hairColor: 0x5a3a20, lipstick: true }, greet: ['HI HON. IT IS ME. FROM BEFORE.', 'I WILL HAVE ONE GROCERY.', 'I LEFT MY CHILDREN IN THE CAR. THERE ARE NINE. IT IS A SMALL CAR.'], slip: ['YOUR HEART IS SO LOUD, HON.', 'I USED TO WORK HERE. IN THE WALLS.', 'WHY DO YOU KEEP LOOKING AT MY HANDS. THERE ARE ONLY TWO.'] },
  { name: 'OFFICER FRIEND', look: { outfit: 'shirt', skin: 0xb9b79c, shirt: 0x34506e, longSleeve: true, pants: 0x232c3a, hair: 'cap', hairColor: 0x1c2836, tag: true }, greet: ['I AM THE LAW. ONE LAW, PLEASE.', 'HAVE YOU SEEN ANY MONSTERS. YOU HAVE NOT. GOOD.'], slip: ['YOU HAVE THE RIGHT TO REMAIN DELICIOUS.', 'I SMELL A CRIME. IT SMELLS LIKE YOU.'] },
  { name: 'A TOURIST', look: { outfit: 'floral', trim: 0xffe9a0, skin: 0xd2b99c, shirt: 0xe0713a, pants: 0xc8b890, hair: 'fedora', hairColor: 0xd8c48a, glasses: true, belly: 0.7, girth: 1.1 }, greet: ['I AM ON HOLIDAY FROM MY GRA... FROM OHIO.', 'WHAT IS LOCAL. ARE YOU LOCAL.'], slip: ['IN OHIO WE HAVE THE USUAL NUMBER OF JAWS.', 'I WOULD LIKE TO TAKE A PICTURE OF YOUR INSIDE.'] },
];
export const TRENCH_DISGUISE: Disguise = {
  name: 'TALL VINCENT',
  look: { skin: 0xc9b08a, shirt: 0xb89a6a, coat: 0xb08d58, pants: 0x4a3a28, hair: 'fedora', hairColor: 0x7a5f3a, moustache: true, glasses: true, scale: 1.14, girth: 1.05 },
  greet: ['Hello! I am one (1) adult. I do taxes and I am tall.', 'One beer for the top of me, please. And snacks for my... knees.'],
  slip: ['Quit wiggling! ...I said to my stomach.', 'Ow! My elbow bit me. As elbows do.', 'Which one of us ordered the... I. Which one of I.'],
};
