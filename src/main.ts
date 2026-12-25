import '@fontsource/bungee/400.css';
import '@fontsource/vt323/400.css';
import '@fontsource/barlow-condensed/600.css';
import './style.css';
import * as THREE from 'three';
import { initGrime } from './world/grime';
import { initLight } from './world/light';
import { Sfx } from './core/audio';
import { g } from './core/ctx';
import { Fx } from './core/fx';
import { Physics } from './core/physics';
import { makeAtlas } from './core/textures';
import { Ui } from './core/ui';
import { clamp } from './core/util';
import { Cast } from './chars/cast';
import { onContact } from './chars/combat';
import { Director } from './game/director';
import { PEOPLE } from './game/people';
import { loadCast } from './chars/body';
import { loadHands } from './player/handmodel';
import { Player } from './player/player';
import { Items } from './world/items';
import { Nav } from './world/nav';
import { FILMED, REFLECTED } from './world/cameras';
import { Stations } from './world/stations';
import { Store } from './world/store';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const landing = $('landing');
const status = $('status');
const vrBtn = $<HTMLButtonElement>('vr');
const flatBtn = $<HTMLButtonElement>('flat');
const hud = $('hud');
const hint = $('hint');
const health = $('health');
const params = new URLSearchParams(location.search);

let started = false;

async function boot() {
  // Signs are painted onto canvases, so the fonts have to be ready first.
  await Promise.all([
    Physics.init(),
    loadHands(),
    loadCast(),
    ...['40px Bungee', '40px VT323', '600 40px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'ABCabc123$')),
  ]);

  g.lowPower = params.has('low') || /OculusBrowser|Quest|Mobile|Android/i.test(navigator.userAgent);
  const r = (g.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
  r.setPixelRatio(Math.min(devicePixelRatio, g.lowPower ? 1 : 1.75));
  r.setSize(innerWidth, innerHeight);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.12;
  r.shadowMap.enabled = !g.lowPower;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.xr.enabled = true;
  r.xr.setReferenceSpaceType('local-floor');
  r.xr.setFoveation(1);

  g.scene = new THREE.Scene();
  g.camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, 0.03, 70);
  g.time = 0;
  g.dt = 1 / 72;
  g.sfx = new Sfx();
  g.physics = new Physics();
  g.physics.onContact = onContact;
  g.nav = new Nav();
  initLight();
  initGrime();
  makeAtlas();
  g.fx = new Fx();
  g.cast = new Cast();
  g.items = new Items();
  g.store = new Store();
  g.stations = new Stations();
  g.player = new Player(canvas);
  g.ui = new Ui();
  g.director = new Director();
  g.sfx.volume = g.player.settings.volume;

  // The security cameras and the mirror see the building and the people, not the loose stock.
  g.scene.traverse((o) => {
    if (o instanceof THREE.Light || (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh))) for (const l of [FILMED, REFLECTED]) if (!o.userData.set) o.layers.enable(l);
  });
  for (const r of [g.camera, g.director.board.root, g.director.guide.root])
    r.traverse((o) => {
      o.layers.disable(FILMED);
      o.layers.disable(REFLECTED);
    });
  // The feed cannot film the screen it is being drawn on, nor the mirror itself.
  for (const o of [g.stations.cameras.screen, g.stations.cameras.mirror]) for (const l of [FILMED, REFLECTED]) o.layers.disable(l);

  g.director.title();
  g.director.board.hide();
  addEventListener('resize', () => {
    if (r.xr.isPresenting) return;
    g.camera.aspect = innerWidth / innerHeight;
    g.camera.updateProjectionMatrix();
    r.setSize(innerWidth, innerHeight);
  });
  r.setAnimationLoop(frame);
  await entrances();
}

async function entrances() {
  let vr = false;
  try {
    vr = (await navigator.xr?.isSessionSupported('immersive-vr')) ?? false;
  } catch {
    /* Blocked by permissions policy. */
  }
  vrBtn.textContent = vr ? 'Enter VR' : 'No headset found';
  vrBtn.disabled = !vr;
  flatBtn.disabled = false;
  status.textContent = vr ? 'Clear some space. You will be swinging.' : 'Open this page in a Quest browser to play in VR.';
  vrBtn.onclick = enterVR;
  flatBtn.onclick = () => {
    g.sfx.start();
    begin();
    // Some browsers return nothing, some a promise that can reject if clicked twice in a row.
    void Promise.resolve(canvas.requestPointerLock() as unknown).catch(() => {});
  };
}

async function enterVR() {
  g.sfx.start();
  vrBtn.disabled = true;
  try {
    const s = await navigator.xr!.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor', 'layers'] });
    s.addEventListener('end', () => {
      vrBtn.disabled = false;
      landing.hidden = false;
      g.sfx.sleep();
      vrBtn.textContent = 'Back into VR';
      g.camera.position.set(0, 1.62, 0);
    });
    await g.renderer.xr.setSession(s);
    // Hold a steady 72 rather than chase 90 and miss.
    const rates = s.supportedFrameRates;
    if (rates && Array.from(rates).includes(72)) void s.updateTargetFrameRate?.(72).catch(() => {});
    landing.hidden = true;
    hud.hidden = true;
    // Wait for one tracked frame so the menu opens where the player is facing.
    pendingBegin = 6;
  } catch (e) {
    vrBtn.disabled = false;
    status.textContent = `Could not start VR: ${e instanceof Error ? e.message : String(e)}`;
  }
}
let pendingBegin = 0;

function begin() {
  if (!started) {
    started = true;
    g.director.title();
  } else g.player.resume();
  landing.hidden = true;
  hud.hidden = g.renderer.xr.isPresenting;
}

document.addEventListener('pointerlockchange', () => {
  // Escape releases the mouse: show the way back in.
  if (!document.pointerLockElement && started && !g.renderer.xr.isPresenting && !params.has('nolock')) {
    landing.hidden = false;
    flatBtn.textContent = 'Resume';
    g.sfx.sleep();
  }
});

const perf = { frames: 0, t: 0, fps: 0, phys: 0 };
let last = 0;
function frame(now: number, xr?: XRFrame) {
  const real = clamp((now - last) / 1000 || 1 / 72, 1 / 240, 0.1);
  last = now;
  perf.frames++;
  perf.t += real;
  if (perf.t > 1) {
    perf.fps = perf.frames / perf.t;
    perf.frames = perf.t = 0;
  }
  if (pendingBegin > 0 && --pendingBegin === 0) begin();
  step(real, xr);
  g.renderer.render(g.scene, g.camera);
}

/** One tick of the whole game. */
function step(real: number, xr?: XRFrame) {
  const p = g.player;
  p.input.read(xr);
  // The landing page is up over a game in progress, or VR is still settling after it: hold everything.
  if (started && (!landing.hidden || pendingBegin > 0)) {
    p.input.flush();
    return;
  }
  // Attract mode: a slow look around the shop behind the landing page.
  if (!started && !p.input.xr) {
    p.input.yaw = -0.55 + Math.sin(g.time * 0.13) * 0.16;
    p.input.pitch = -0.1;
  }
  if (p.input.menu && started) g.director.toggleMenu();
  // Browsers cannot catch up on a dropped frame, so slow the world slightly instead of letting physics explode.
  let dt = Math.min(real, 1 / 40);
  if (g.fx.slowmo > 0) {
    g.fx.slowmo -= real;
    dt *= 0.3;
  }
  const scale = g.director.timeScale();
  dt *= scale;
  if (scale === 0) {
    // Paused: hands still move so the menu can be pressed.
    g.dt = 1 / 72;
    p.control = false;
    p.menuOnly(real);
    g.director.update(0, real);
    g.ui.update(g.cast.headOf);
    p.input.flush();
    return;
  }
  p.control = true;
  g.dt = dt;
  g.time += dt;
  p.update(dt);
  g.cast.update(dt);
  const t0 = performance.now();
  g.physics.step(dt);
  perf.phys += (performance.now() - t0 - perf.phys) * 0.05;
  g.items.update();
  g.cast.settle(dt);
  p.syncHands(dt);
  g.stations.update(dt);
  g.store.update(dt);
  g.director.update(dt, real);
  g.fx.update(dt);
  g.fx.flushShadows();
  g.director.guide.update(dt);
  g.ui.update(g.cast.headOf);
  g.sfx.listen(g.camera);
  g.sfx.ambient(dt, g.store.creep);
  if (!hud.hidden) {
    if (hint.textContent !== p.hint) hint.textContent = p.hint;
    health.classList.toggle('on', p.health < 100);
    (health.firstElementChild as HTMLElement).style.width = `${p.health}%`;
  }
  p.input.flush();
}

if (params.has('debug')) Object.assign(window, { game: g, perf, stepGame: step, onContact, beginGame: begin, THREE, PEOPLE_BY_ID: Object.fromEntries(PEOPLE.map((p) => [p.id, p])) });

boot().catch((e) => {
  console.error(e);
  status.textContent = `Something went wrong while opening the store: ${e instanceof Error ? e.message : String(e)}`;
});
