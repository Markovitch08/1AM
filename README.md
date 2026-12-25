# 1AM

A WebXR night shift. You are the only clerk at a convenience store. Ring people up, cook them something, and deal with whatever comes in once the clock sticks at 1:00.

![A ghoul and a man in a bear suit attack between the shelves](docs/fight.jpg)

Built for Quest 3 and 3S in the headset's own browser. It also runs on a computer with mouse and keyboard.

![Big Doug waiting for a burger on the order mat](docs/burger.jpg)

## Playing

**Story** is seven nights. Your manager phones, customers arrive, the clock stops, and somebody in the queue is not a customer. Each night adds something: hot food, ghosts, the security cameras, blackouts, copycats, and the Regional Manager.

The game mostly leaves you to work it out. If you get stuck on the same step for a while, a yellow marker shows up for a few seconds. An arrow at the edge of view means something is right behind you. Set Options > Guide to `always` for every step or `off` for none. The pause board has a reminder of what is new tonight. Ring the bell, or put the phone back, to cut the nightly call short.

From the second night customers keep arriving while you fight, and ghouls start to box: they string blows together, circle, go low when your hands are high, and cover their faces. Hit them in the stomach, or hit them mid-swing. From the fourth, some impostors look and mostly talk like anyone else.

![Something standing in the stockroom, on the security monitor](docs/camera.jpg)

**Hard** is a button on the title board, with its own grades. People wait less and want more, nearly every impostor is convincing, raids are bigger, enemies fake more punches, you heal slowly, and two knockouts end the shift.

**Sandbox** never ends. It has a control board for summoning anything, changing gravity and repairing the store.

| | VR | Mouse and keyboard |
|---|---|---|
| Punch | Swing. Speed is damage | Left click |
| Grab, press | Grip, or just push the button | Right click or E |
| Use what you hold | Trigger | Hold left click |
| Throw | Let go mid-swing | Left click |
| Walk, run | Left stick, click to run | WASD, Shift |
| Turn | Right stick | Mouse |
| Vault the counter | Grab it and pull, or A | Space |
| Menu | Y | M |

Things worth knowing:

- Slide products over the red glass to scan them, then hit the gold bell. Cash goes in the drawer.
- Food goes on the orange mat. Recipes are on the wall behind you. Pink is raw, black is burnt.
- Customers can be hit. They complain, then warn you, then fight back. Knock one out and they are gone for the night, and they remember you on the next one.
- Nobody pulls a scary face to warn you. Listen to what customers say and watch how they stand: an impostor never looks away, and gets small things wrong.
- To be sure, test them. Impostors have glowing eyes on the shop floor camera and no reflection in the round mirror behind you. The scan gun takes a temperature, and people are about 36. The purple torch shows handprints on the shopping, and people have five fingers.
- Scan an impostor twice and it panics: you get a bonus and it starts the fight hurt. Real customers lose patience when you scan them.
- The green button by the monitor flips between three cameras. From the fourth night something comes closer in the car park or the stockroom while nobody is watching it. Keep it on the screen until it leaves, or it comes in. The red button locks the front door.
- Ghosts can only be hit while they glow. Copycats only move when you are not looking.
- Monsters finish a swing even if you hit them, and wrench free if you hold on too long. Wear one down first, then throw it.
- Walls, windows and shelves break if you throw somebody hard enough. Dale has insurance: it hardly touches your grade and never your pay.
- Cash you put in the drawer is yours to keep. Spend it on bats and worse under **Weapons**, on the title and end-of-night boards. What you buy hangs on the wall behind the counter for good.
- Hit the radio to change the station.
- The microwave and the drinks machine share one gap in the counter. Pull the red lever to swap them.
- Doors open: pull the microwave or the double cupboard by the handle, shove them shut with a palm. On a flat screen, click them.
- The grill, the fryer and the shop lights have switches. Nothing cooks on a cold grill.

## Running it

```bash
npm install
npm run dev
```

WebXR only works over HTTPS or on `localhost`. To test on a headset, use the published site, or forward the dev server over USB with `adb reverse tcp:5173 tcp:5173` and open `http://localhost:5173` in the headset.

## Tests

```bash
npm test
npm run build && npm run test:e2e
```

The first runs the rules (orders, grading, saves, night scripts, pathfinding). The second plays the built game in headless Chromium, including every story night and a session on an emulated Quest 3. The game has not yet been tested on a physical headset. The end-to-end tests need Playwright (`npm install --no-save playwright && npx playwright install chromium`).

Add `?debug` to the address for `window.game`, and `?low` to force the headset graphics profile on a computer.

## Publishing

`.github/workflows/ci.yml` builds and tests every push, and publishes `main` to GitHub Pages. In the repository settings, set Pages > Source to "GitHub Actions" once.

## Layout

| Folder | What is in it |
|---|---|
| `src/core` | Physics wrapper, sound synthesis, textures, particles, text |
| `src/world` | The store, breakable walls, items, cooking and counter machines, pathfinding |
| `src/player` | Controllers, hands, movement, vaulting |
| `src/chars` | Ragdolls, animation, customer and monster behaviour, fighting |
| `src/game` | Nights, customers, monsters, orders, menus, saves |

New customers go in `src/game/people.ts`, monsters in `src/game/monsters.ts` and nights in `src/game/nights.ts`. Every per-night and Hard mode number is in `src/game/difficulty.ts`.

## Credits

The people and monsters are from ["Characters_ Extras"](https://sketchfab.com/3d-models/characters--extras-f2b0b976ecdd47b49254b512c7f152b3) by [Elbolillo](https://sketchfab.com/Elbolilloduro), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: rigged so they can move, resized, textures compressed, stains recoloured from red, and blinking, talking, bruises and blank faces drawn on in a shader. `tools/rig_cast.py` turns the original download into `src/assets/cast.glb`.

The player's hands are ["Free Pack - VR Hands (Rigged)"](https://sketchfab.com/3d-models/free-pack-vr-hands-rigged-b3b8309e59c748e3956531c8f57dd233) by [PolyOne Studio](https://sketchfab.com/polyone), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: texture reduced to 1024 px, idle animation removed, finger poses made in code, arm trimmed at the wrist, sleeves added.

Everything else, sound included, is generated in code. Uses [three.js](https://threejs.org), [Rapier](https://rapier.rs) and the Bungee, VT323 and Barlow Condensed fonts.
