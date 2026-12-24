import type { MonsterId } from './monsters';
import type { RecipeId } from './orders';

export type Beat =
  /** `stranger` is anyone unfamiliar who has not been in yet tonight. */
  | { t: 'person'; id: string; products: number; food?: RecipeId[] }
  | { t: 'impostor'; as: MonsterId; products: number; food?: RecipeId[]; copy?: string }
  /** The clock sticks at 1:00 and the store goes wrong. */
  | { t: 'oneam'; note: string }
  | { t: 'blackout'; secs: number }
  /** Already-revealed creatures arriving through the front, together. */
  | { t: 'raid'; pack: MonsterId[] }
  | { t: 'boss' };
export interface Night {
  title: string;
  /** Voicemail from Dale, the manager. */
  call: string[];
  /** The short version of the call, on the pause board for anyone who wants it. */
  tips: string[];
  beats: Beat[];
  /** Shown on the end-of-shift receipt. */
  outro: string;
}

const person = (id: string, products: number, ...food: RecipeId[]): Beat => ({ t: 'person', id, products, food });
const fake = (as: MonsterId, products: number, ...food: RecipeId[]): Beat => ({ t: 'impostor', as, products, food });

export const NIGHTS: Night[] = [
  {
    title: 'ORIENTATION',
    call: ['Hey champ, it is Dale. Your manager. We have not met and we never will.', 'Easy job. They put stuff down, you scan it, you hit the bell. Cash goes in the drawer.', 'The gate on the counter is welded shut. Insurance thing. You can hop it. Or not! Haha. Do not worry about it.', 'Oh, and if the clock gets stuck at one, that is normal. Just... keep serving. Bye!'],
    tips: ['Scan items over the red glass', 'Then hit the gold bell'],
    beats: [person('priya', 1), person('tanner', 2), person('gertrude', 1), { t: 'oneam', note: 'The clock has stopped.' }, person('brenda', 2), fake('ghoul', 1)],
    outro: 'Dale: "Heard you had a visitor. Did you upsell him? Spend your wages on something heavy."',
  },
  {
    title: 'HOT FOOD',
    call: ['Dale again. Great news, we are legally a restaurant now.', 'Grill is behind you. Pink is raw, brown is good, black is a lifestyle. Recipes are on the wall.', 'Meat is right next to the grill. Buns and the wet stuff are in the bins on your left. Drinks are on your right.', 'Last clerk said some customers were "not blinking". He does not work here any more. He does not work anywhere. Anyway! Burgers!'],
    tips: ['Cook meat on the grill behind you', 'Stack it on a bun, put it on the orange mat, ring the bell'],
    beats: [person('marcus', 0, 'hotdog'), person('kyle', 1), person('doug', 0, 'burger'), person('linda', 2), { t: 'oneam', note: 'It is one again.' }, fake('ghoul', 0, 'hotdog'), person('zeke', 1, 'fries'), fake('ghoul', 2)],
    outro: 'Dale: "Health inspector came by. Then he left very fast. That is a pass."',
  },
  {
    title: 'COLD SPOT',
    call: ['Dale here. So the drinks machine works now. Do not ask what was in it.', 'Cup under the nozzle, hit the button. Coffee, cola, or blue. Nobody knows what flavour blue is.', 'If it gets cold and you can see your breath, that is the ghosts. You cannot hit them when they are see-through. Wait until they glow.', 'I should have opened with that. Night night!'],
    tips: ['Ghosts are only solid while they glow', 'Cups are on your right'],
    beats: [person('rosa', 0, 'coffee'), person('chad', 1, 'slush'), person('abernathy', 0, 'coffee'), person('priya', 1, 'fries'), { t: 'oneam', note: 'You can see your breath.' }, fake('ghost', 1), person('brenda', 1, 'cola'), fake('ghost', 0, 'coffee'), fake('ghoul', 1)],
    outro: 'Dale: "One of them left a tip. In 1974 money. Nice."',
  },
  {
    title: 'ONE (1) ADULT',
    call: ['Champ! Dale! We got security cameras. Little telly on your right.', 'Corporate says some customers "show up different" on it. Glowing eyes, that sort of thing. Probably the lens.', 'Some of them have been practising. They sound like people now. Trust the telly.', 'There is also a red button that locks the front door. If you do not like the look of someone, do not let them in.', 'And if a very tall man asks for beer, check how many voices he has.'],
    tips: ['Watch the monitor: impostors have glowing eyes', 'Red button locks the front door'],
    beats: [person('gertrude', 2), person('doug', 0, 'hotdog', 'fries'), fake('trench', 2), person('zeke', 2), { t: 'oneam', note: 'Something is giggling.' }, person('marcus', 0, 'cheeseburger'), fake('trench', 1), { t: 'raid', pack: ['gremlin', 'gremlin', 'gremlin'] }, person('stranger', 1), fake('ghoul', 1, 'burger')],
    outro: 'Dale: "Did you card him? Did you card ALL of him?"',
  },
  {
    title: 'BLACKOUT',
    call: ['Dale. Heads up, the power is a bit moody tonight. Or something is eating it.', 'If the lights go, stay behind the counter. Unless it is the Long One. Then the counter is... decorative.', 'You have a bat on the wall behind you. The fish also works. The fish has worked before.', 'You are doing great. You have lasted longer than most. That is not a joke, that is the average.'],
    tips: ['Weapons are on the wall behind you', 'Shelves can be pulled over'],
    beats: [person('linda', 1, 'coffee'), person('kyle', 2), person('abernathy', 1, 'burger'), { t: 'blackout', secs: 16 }, person('rosa', 1), { t: 'oneam', note: 'It has to duck to get in.' }, fake('long', 1), person('stranger', 0, 'works'), { t: 'blackout', secs: 26 }, { t: 'raid', pack: ['ghoul', 'ghoul', 'gremlin'] }, fake('long', 0, 'fries')],
    outro: 'Dale: "Power company says there is no store at this address."',
  },
  {
    title: 'REPEAT CUSTOMERS',
    call: ['Dale. Do me a favour. Count the customers.', 'We had one Priya on camera last night. And then we had a second Priya.', 'They are very good, but they cannot do it while you are watching. So watch. Do not blink. You can blink a bit.', 'Hey. For what it is worth. I would have liked to meet you.'],
    tips: ['Copycats freeze while you look at them', 'Use the scan gun on anyone suspicious'],
    beats: [person('priya', 1, 'coffee'), { t: 'impostor', as: 'copycat', products: 1, food: ['coffee'], copy: 'priya' }, person('doug', 0, 'works'), person('tanner', 2), { t: 'oneam', note: 'You have seen this customer before.' }, { t: 'impostor', as: 'copycat', products: 2, copy: 'gertrude' }, person('gertrude', 2), fake('ghost', 1), { t: 'impostor', as: 'copycat', products: 0, food: ['hotdog'], copy: 'marcus' }, person('stranger', 1), { t: 'raid', pack: ['copycat', 'copycat', 'ghost'] }],
    outro: 'Dale: "I got a call from you tonight. You sounded fine. Was that you?"',
  },
  {
    title: 'REGIONAL MANAGER',
    call: ['It is Dale. Listen, I have to be quick.', 'I used to work your shift. I never clocked out. That is why the clock sticks: somebody has to be on it.', 'He is coming in tonight. The Regional Manager. He owns the hour. He will be polite, and then he will not.', 'Break the store. Break ALL of it. It is his. And champ? Employee of the month. I mean it.'],
    tips: ['Tonight, wreck the place'],
    beats: [person('brenda', 1, 'cheeseburger'), person('stranger', 1), fake('trench', 1), person('rosa', 0, 'coffee', 'fries'), { t: 'oneam', note: 'He is here for your review.' }, fake('ghost', 1), { t: 'raid', pack: ['ghoul', 'ghost', 'gremlin'] }, { t: 'boss' }],
    outro: 'The clock on the wall says 1:01. It has never said that before.',
  },
];
