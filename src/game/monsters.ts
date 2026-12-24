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
  /** Sometimes it turns up like this instead. */
  other?: Look;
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
  /** Fights properly: strings of blows, a guard, footwork. 0 to 1, scaled by the night. */
  brawl: number;
  /** 0 to 1: how little it cares about being hit. */
  heft: number;
  goo: number;
  lines: string[];
  dying: string[];
}

export const MONSTERS: Record<MonsterId, Monster> = {
  ghoul: { id: 'ghoul', title: 'GHOUL', tip: 'Covers its face. Not its stomach.', look: { model: 'ghoul', ooze: 0x9be34a }, hp: 130, brawl: 1, heft: 0.5, speed: 1.75, dmg: 14, pitch: 0.55, stance: 'creep', moves: ['jab', 'hook', 'slam'], cooldown: 1.2, vaultAfter: 6, throws: 0.25, goo: 0x9be34a, lines: ['I WAS SO CLOSE TO BEING NORMAL.', 'YOUR MEAT IS ON THE CLOCK.', 'I DID THE VOICE AND EVERYTHING.'], dying: ['tell... my... parole officer...', 'zero... stars...'] },
  ghost: { id: 'ghost', title: 'GHOST', tip: 'Only solid when it glows bright. Wait for it.', look: { model: 'ghost', ghost: true, ooze: 0x8fe8ff }, hp: 94, brawl: 0, heft: 0.25, speed: 1.5, dmg: 10, pitch: 1.9, stance: 'float', moves: ['slam', 'jab'], cooldown: 1.6, vaultAfter: 0.5, throws: 0.7, goo: 0x8fe8ff, lines: ['I PAID IN 1974 AND I WANT MY CHANGE.', 'YOU CANNOT FIRE WHAT IS ALREADY DEAD.', 'BOO. SORRY. FORCE OF HABIT.'], dying: ['oh... that is... brighter...'] },
  long: { id: 'long', title: 'THE LONG ONE', tip: 'That counter will not keep it off you.', look: { model: 'long', ooze: 0x7a2fd0 }, hp: 185, brawl: 0.8, heft: 0.6, speed: 1.45, dmg: 18, pitch: 0.42, stance: 'long', moves: ['hook', 'slam', 'jab'], cooldown: 1.7, vaultAfter: 5, throws: 0.1, goo: 0x7a2fd0, lines: ['THE CEILING IS LOW. YOU ARE LOWER.', 'I HAVE BEEN OUTSIDE FOR A VERY LONG TIME.', 'BEND. LIKE. ME.'], dying: ['so... short...'] },
  trench: { id: 'trench', title: 'JUST ONE GUY', tip: 'There is more than one guy.', look: { model: 'bear', ooze: 0xb8d838 }, other: { model: 'handbear', ooze: 0xb8d838 }, hp: 95, brawl: 0.7, heft: 0.35, speed: 1.3, dmg: 11, pitch: 1.6, stance: 'creep', moves: ['hook', 'jab'], cooldown: 1.4, vaultAfter: 9, throws: 0.6, goo: 0xb8d838, lines: ['WE MEAN. *I* AM VERY ANGRY.', 'WHO SAID THAT? NOT MY STOMACH.'], dying: [''] },
  gremlin: { id: 'gremlin', title: 'GREMLIN', tip: 'Small enough to throw. So throw it.', look: { model: 'gremlin', ooze: 0xb8d838 }, hp: 24, brawl: 0, heft: 0, speed: 2.5, dmg: 5, pitch: 2.5, stance: 'small', moves: ['slam', 'jab'], cooldown: 0.9, vaultAfter: 1.5, throws: 0.5, goo: 0xb8d838, lines: ['MINE!', 'KNEES! KNEES! KNEES!', 'WE WERE A PERSON!'], dying: ['eep'] },
  copycat: { id: 'copycat', title: 'COPYCAT', tip: 'It only moves when you look away.', look: { model: 'raven', blank: true }, hp: 122, brawl: 0, heft: 0.45, speed: 3.4, dmg: 16, pitch: 0.75, stance: 'creep', moves: ['hook', 'slam'], cooldown: 1.1, vaultAfter: 1.5, throws: 0, goo: 0xf2ead8, lines: ['', '', 'hello kevin'], dying: ['was i good at it'] },
  boss: { id: 'boss', title: 'THE REGIONAL MANAGER', tip: 'Use the store. All of it.', look: { model: 'boss', ooze: 0xff7a2a }, hp: 680, brawl: 0.9, heft: 0.85, speed: 1.55, dmg: 24, pitch: 0.36, stance: 'fight', moves: ['slam', 'hook', 'jab'], cooldown: 1.5, vaultAfter: 4, throws: 0.6, goo: 0xff7a2a, lines: ['YOUR PERFORMANCE REVIEW IS OVERDUE.', 'THIS STORE HAS BEEN OPEN FOR 200 YEARS.', 'WE ARE A FAMILY HERE. I EAT MY FAMILY.', 'SYNERGY!', 'YOU MISSED A SPOT.'], dying: ['i will... circle back... to this...'] },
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
  { name: 'GREG HUMAN', look: { model: 'greg' }, greet: ['GOOD EVENING. I TOO AM EMPLOYED.', 'HELLO. I HAVE COME FOR THE FOOD THAT WE ALL EAT.', 'WHAT WEATHER. I FELT IT WITH MY SKIN.'], slip: ['MY WIFE, WHO IS ALSO PRESENT ON EARTH, SAYS HELLO.', 'DO NOT BE ALARMED BY THE NOISE. THAT IS MY KNEE. IT IS MEANT TO SPEAK.', 'IS IT WARM. ARE YOU WARM. HOW WARM.'] },
  { name: 'SUSAN', look: { model: 'susan' }, greet: ['HI HON. IT IS ME. FROM BEFORE.', 'I WILL HAVE ONE GROCERY.', 'I LEFT MY CHILDREN IN THE CAR. THERE ARE NINE. IT IS A SMALL CAR.'], slip: ['YOUR HEART IS SO LOUD, HON.', 'I USED TO WORK HERE. IN THE WALLS.', 'WHY DO YOU KEEP LOOKING AT MY HANDS. THERE ARE ONLY TWO.'] },
  { name: 'OFFICER FRIEND', look: { model: 'officer' }, greet: ['I AM THE LAW. ONE LAW, PLEASE.', 'HAVE YOU SEEN ANY MONSTERS. YOU HAVE NOT. GOOD.'], slip: ['YOU HAVE THE RIGHT TO REMAIN DELICIOUS.', 'I SMELL A CRIME. IT SMELLS LIKE YOU.'] },
  { name: 'A TOURIST', look: { model: 'tourist' }, greet: ['I AM ON HOLIDAY FROM MY GRA... FROM OHIO.', 'WHAT IS LOCAL. ARE YOU LOCAL.'], slip: ['IN OHIO WE HAVE THE USUAL NUMBER OF JAWS.', 'I WOULD LIKE TO TAKE A PICTURE OF YOUR INSIDE.'] },
];
export const TRENCH_DISGUISE: Disguise = {
  name: 'TALL VINCENT',
  look: { model: 'vincent' },
  greet: ['Hello! I am one (1) adult. I do taxes and I am tall.', 'One beer for the top of me, please. And snacks for my... knees.'],
  slip: ['Quit wiggling! ...I said to my stomach.', 'Ow! My elbow bit me. As elbows do.', 'Which one of us ordered the... I. Which one of I.'],
};
