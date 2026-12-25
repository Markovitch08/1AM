// Plays the built game in headless Chromium, on a flat screen and through an emulated Quest 3.
// Usage: npm run test:e2e            (all scenarios)
//        npm run test:e2e -- xr      (only scenarios whose name contains "xr")
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { preview } from 'vite';
import scenarios from './scenarios.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const only = process.argv[2] ?? '';

const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = `http://127.0.0.1:${server.httpServer.address().port}/?debug&nolock`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const iwer = readFileSync(new URL('../../node_modules/iwer/build/iwer.min.js', import.meta.url), 'utf8');

async function play(s) {
  const t0 = Date.now();
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    if (s.xr) {
      await page.addInitScript(iwer);
      await page.addInitScript(() => {
        window.device = new IWER.XRDevice(IWER.metaQuest3);
        // Chromium has its own headset-less WebXR; step in front of it.
        window.device.installRuntime({ forceInstall: true });
      });
    }
    await page.goto(url + (s.query ?? ''));
    await page.waitForFunction(() => window.game && !document.getElementById('flat').disabled, null, { timeout: 40000 });
    if (!s.xr) await page.evaluate(helpers);
    const out = await s.run(page);
    if (errors.length) throw new Error(`browser errors:\n${errors.join('\n')}`);
    console.log(`ok    ${s.name}  (${((Date.now() - t0) / 1000).toFixed(1)}s)${out ? `  ${out}` : ''}`);
    return true;
  } catch (e) {
    console.log(`FAIL  ${s.name}\n${e.message}\n${errors.join('\n')}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fail-${s.name.replace(/\W+/g, '-')}.png` }).catch(() => {});
    return false;
  } finally {
    await ctx.close();
  }
}

/** Runs in the page: take the clock away from the browser so scenarios are quick and repeatable. */
function helpers() {
  const g = window.game;
  g.renderer.setAnimationLoop(null);
  window.beginGame();
  document.getElementById('landing').hidden = true;
  // The monitor and the mirror are slow to draw in software, and no scenario looks at the picture.
  g.stations.cameras.film = () => {};
  /** Step the game for `secs`, stopping early once `until` is true. Returns seconds used, or -1. */
  window.run = (secs, until) => {
    for (let k = 0; k < secs * 72; k++) {
      window.stepGame(1 / 72);
      if (until?.(k / 72)) return k / 72;
    }
    return -1;
  };
  window.stand = (x, z, yaw = 0, pitch = -0.1) => {
    g.player.rig.position.set(x, 0, z);
    g.player.input.yaw = yaw;
    g.player.input.pitch = pitch;
  };
  window.sandbox = () => {
    const d = g.director;
    d.startSandbox();
    d.box.customers = d.box.monsters = false;
    d.gap = 1e9;
    return d;
  };
  window.item = (id, x, y, z) => g.items.spawn(id, { x, y, z });
  window.punch = (c, part, speed) => c.hit(part, 3 + (speed - 1.3) * 4.2, { x: 0, y: 0.1, z: -1 }, speed / 5.5, 'fist');
  /** Nothing anywhere has gone to NaN or left the planet. */
  window.sane = () => {
    const bad = [];
    for (const i of g.items.all) if (!Number.isFinite(i.pos.x + i.pos.y + i.pos.z)) bad.push(i.def.id);
    for (const c of g.cast.active) for (const p of c.rig.pos) if (!Number.isFinite(p.x + p.y + p.z)) bad.push(c.name);
    return bad.join();
  };
}

const picked = scenarios.filter((s) => s.name.includes(only));
if (!picked.length) throw new Error(`no scenario matches "${only}"`);
const results = [];
// A few at a time: software rendering is heavy.
const queue = [...picked];
await Promise.all([0, 1, 2].map(async () => {
  for (let s; (s = queue.shift()); ) results.push(await play(s));
}));
await browser.close();
await server.close();
const failed = results.filter((r) => !r).length;
console.log(`${results.length - failed}/${results.length} scenarios passed`);
process.exit(failed ? 1 : 0);
