# 1AM

WebXR game: TypeScript, three.js, Rapier. No framework. `README.md` has the layout and controls.

- Check work with `npm test`, then `npm run build && npm run test:e2e` (or `-- <word>` for matching scenarios). E2E plays `dist/`, so build first.
- `src/core/ctx.ts` exports `g`, the one shared game context. `src/main.ts` sets it up and owns the frame order.
- Target is a Quest 3 browser at 72 Hz. `g.lowPower` is that profile: no shadow maps, fewer characters. Keep one draw call per item type (instancing) and one skinned mesh per character.
- Hands and held items are moved by velocity, never teleported, so contacts carry real speed. All damage starts in `src/chars/combat.ts`.
- Hand space: fingertips -Z, thumb +Y. Characters face +Z at yaw 0; the player faces -Z.
- `src/game/orders.ts`, `nights.ts`, `people.ts`, `save.ts` and `src/world/nav.ts` must stay importable without a browser.
