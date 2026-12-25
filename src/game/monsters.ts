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
  /** 0 to 1: how loosely it hangs together. */
  limp: number;
  goo: number;
  lines: string[];
  dying: string[];
}

export const MONSTERS: Record<MonsterId, Monster> = {
  ghoul: { id: 'ghoul', title: 'GHOUL', tip: 'Covers its face. Not its stomach.', look: { model: 'ghoul', ooze: 0x9be34a }, hp: 175, brawl: 1, heft: 0.5, limp: 1, speed: 1.75, dmg: 14, pitch: 0.55, stance: 'creep', moves: ['jab', 'hook', 'slam'], cooldown: 1.2, vaultAfter: 6, throws: 0.25, goo: 0x9be34a, lines: ['I WAS SO CLOSE TO BEING NORMAL.', 'YOUR MEAT IS ON THE CLOCK.', 'I DID THE VOICE AND EVERYTHING.'], dying: ['tell... my... parole officer...', 'zero... stars...'] },
  ghost: { id: 'ghost', title: 'GHOST', tip: 'Only solid when it glows bright. Wait for it.', look: { model: 'ghost', ghost: true, ooze: 0x8fe8ff }, hp: 125, brawl: 0, heft: 0.25, limp: 0.7, speed: 1.5, dmg: 10, pitch: 1.9, stance: 'float', moves: ['slam', 'jab'], cooldown: 1.6, vaultAfter: 0.5, throws: 0.7, goo: 0x8fe8ff, lines: ['I PAID IN 1974 AND I WANT MY CHANGE.', 'YOU CANNOT FIRE WHAT IS ALREADY DEAD.', 'BOO. SORRY. FORCE OF HABIT.'], dying: ['oh... that is... brighter...'] },
  long: { id: 'long', title: 'THE LONG ONE', tip: 'That counter will not keep it off you.', look: { model: 'long', ooze: 0x7a2fd0 }, hp: 250, brawl: 0.8, heft: 0.6, limp: 1, speed: 1.45, dmg: 18, pitch: 0.42, stance: 'long', moves: ['hook', 'slam', 'jab'], cooldown: 1.7, vaultAfter: 5, throws: 0.1, goo: 0x7a2fd0, lines: ['THE CEILING IS LOW. YOU ARE LOWER.', 'I HAVE BEEN OUTSIDE FOR A VERY LONG TIME.', 'BEND. LIKE. ME.'], dying: ['so... short...'] },
  trench: { id: 'trench', title: 'JUST ONE GUY', tip: 'There is more than one guy.', look: { model: 'bear', ooze: 0xb8d838 }, other: { model: 'handbear', ooze: 0xb8d838 }, hp: 150, brawl: 0.7, heft: 0.35, limp: 1, speed: 1.3, dmg: 11, pitch: 1.6, stance: 'creep', moves: ['hook', 'jab'], cooldown: 1.4, vaultAfter: 9, throws: 0.6, goo: 0xb8d838, lines: ['WE MEAN. *I* AM VERY ANGRY.', 'WHO SAID THAT? NOT MY STOMACH.'], dying: [''] },
  gremlin: { id: 'gremlin', title: 'GREMLIN', tip: 'Goes for the ribs. Still light enough to throw.', look: { model: 'gremlin', ooze: 0xb8d838 }, hp: 85, brawl: 0.45, heft: 0.2, limp: 0.9, speed: 1.85, dmg: 10, pitch: 1.9, stance: 'small', moves: ['slam', 'hook', 'jab'], cooldown: 1.25, vaultAfter: 4, throws: 0.5, goo: 0xb8d838, lines: ['MINE!', 'KNEES! KNEES! KNEES!', 'WE WERE A PERSON!'], dying: ['eep'] },
  copycat: { id: 'copycat', title: 'COPYCAT', tip: 'It only moves when you look away.', look: { model: 'raven', blank: true }, hp: 165, brawl: 0, heft: 0.45, limp: 0.85, speed: 3.4, dmg: 16, pitch: 0.75, stance: 'creep', moves: ['hook', 'slam'], cooldown: 1.1, vaultAfter: 1.5, throws: 0, goo: 0xf2ead8, lines: ['', '', 'hello kevin'], dying: ['was i good at it'] },
  boss: { id: 'boss', title: 'THE REGIONAL MANAGER', tip: 'Use the store. All of it.', look: { model: 'boss', ooze: 0xff7a2a }, hp: 880, brawl: 0.9, heft: 0.85, limp: 0.8, speed: 1.55, dmg: 24, pitch: 0.36, stance: 'fight', moves: ['slam', 'hook', 'jab'], cooldown: 1.5, vaultAfter: 4, throws: 0.6, goo: 0xff7a2a, lines: ['YOUR PERFORMANCE REVIEW IS OVERDUE.', 'THIS STORE HAS BEEN OPEN FOR 200 YEARS.', 'WE ARE A FAMILY HERE. I EAT MY FAMILY.', 'SYNERGY!', 'YOU MISSED A SPOT.'], dying: ['i will... circle back... to this...'] },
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
  {
    name: 'GREG HUMAN',
    look: { model: 'greg' },
    greet: ['Good evening. I too am employed.', 'Hello. I have come for the food that we all eat.', 'What weather. I felt it with my skin.'],
    slip: ['My wife, who is also present on Earth, says hello.', 'Ignore the noise. That is my knee. It is meant to speak.', 'Is it warm? Are you warm? How warm?'],
  },
  {
    name: 'SUSAN',
    look: { model: 'susan' },
    greet: ['Hi hon. It is me. From before.', 'I will have one grocery.', 'I left my children in the car. There are nine. It is a small car.'],
    slip: ['Your heart is so loud, hon.', 'I used to work here. In the walls.', 'Why do you keep looking at my hands? There are only two.'],
  },
  {
    name: 'OFFICER FRIEND',
    look: { model: 'officer' },
    greet: ['I am the law. One law, please.', 'Have you seen any monsters? You have not. Good.'],
    slip: ['You have the right to remain delicious.', 'I smell a crime. It smells like you.'],
  },
  {
    name: 'A TOURIST',
    look: { model: 'tourist' },
    greet: ['I am on holiday from my gra... from Ohio.', 'What is local? Are you local?'],
    slip: ['In Ohio we have the usual number of jaws.', 'I would like to take a picture of your inside.'],
  },
];
/** What gets out when a good one is trying hard. Each says something about what is underneath. */
export const ODD: Record<Exclude<MonsterId, 'boss'>, string[]> = {
  ghoul: ['Is the meat resting? It looks like it is resting.', 'Do you sell any with the bones still in?', 'I ate earlier. He was fine.', 'You have very good colour. For now.', 'I will eat this with my mouth.'],
  ghost: ['Is it still three cents?', 'I used to come here before the fire.', 'Does the door always let the warm out like that?', 'What year are we doing?', 'I would open it myself, but my hand goes through.'],
  long: ['Your ceiling is very close.', 'I can see the top of your shelves. It is lonely up there.', 'I had to fold up to get in the car.', 'Do these come in longer?', 'Forgive the noise. That is just my back arriving.'],
  trench: ['We are fine. I. I are fine.', 'Hold still. Not you.', 'That was my stomach. It says hello.', 'We take turns with the feet.'],
  gremlin: ['Mine. I mean. Yours. For now.', 'Is that shiny one for sale?', 'We are full height for our age.'],
  copycat: ['I already said that. Another me did.', 'You look just like the clerk from yesterday. So do I.', 'Say that again. I want to get it right.', 'What do I normally have?', 'I love my hobbies. Which are they?'],
};
/** And what any of them might come out with. */
export const ODD_ANY: string[] = ['Good morning. Is it morning? Which one?', 'You breathe so regularly.', 'I have been alive ever since I was born.', 'My birthday is soon as well. All of them.', 'I blinked just now. You missed it.', 'Do the lights hurt you too?', 'I drove here. With my legs.', 'Is it hot in there? In you?', 'I am normally taller. I mean, I am this tall.', 'Lovely night. I like that it does not end.', 'I have a name. You can read it on me.'];

export const TRENCH_DISGUISE: Disguise = {
  name: 'TALL VINCENT',
  look: { model: 'vincent' },
  greet: ['Hello! I am one (1) adult. I do taxes and I am tall.', 'One beer for the top of me, please. And snacks for my... knees.'],
  slip: ['Quit wiggling! ...I said to my stomach.', 'Ow! My elbow bit me. As elbows do.', 'Which one of us ordered the... I. Which one of I.'],
};
