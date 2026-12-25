import assert from 'node:assert/strict';

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

export default [
  {
    name: 'checkout: scan, bell, cash, drawer',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.priya, 1, []);
        const came = run(60, () => d.current === b && b.asked === 2);
        const it = b.brought[0];
        it.ent.body.setTranslation({ x: 0.4, y: 1.05, z: 1.64 }, true);
        it.wake();
        run(1);
        const scans = game.stations.scans.length;
        d.bell();
        run(1);
        const cash = game.items.all.filter((i) => i.def.id === 'cash');
        for (const c of cash) {
          c.wake();
          c.ent.body.setTranslation({ x: 0.86, y: 1.1, z: 1.98 }, true);
          run(1);
        }
        const gone = run(60, () => !b.c.alive);
        return { came, scans, served: d.stats.served, score: d.stats.scoreSum, pay: d.stats.pay, cash: cash.length, gone, bad: sane() };
      });
      assert(r.came > 0, 'customer reached the counter');
      assert.equal(r.scans, 1);
      assert.equal(r.served, 1);
      assert.equal(r.score, 100);
      assert(r.cash > 0 && r.pay > 0, `paid ${r.pay} from ${r.cash} notes`);
      assert(r.gone > 0, 'customer went home');
      assert.equal(r.bad, '');
    },
  },
  {
    name: 'kitchen: grill, stack, fry, pour, microwave',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        const patty = item('patty', -0.72, 1.12, 3.43);
        item('potato', 0.17, 1.25, 3.43);
        // The drinks machine comes up when the lever goes down.
        const S = game.stations;
        S.doors.find((d) => d.name === 'lever').toggle();
        run(3);
        const tap = S.buttons.find((b) => b.hint === 'coffee');
        const cup = item('cup', tap.pos.x, 1.02, 3.31);
        run(0.5);
        tap.press();
        run(8);
        const cook = patty.cook;
        const bun = item('bun', -0.98, 1.0, 1.63);
        run(0.6);
        game.items.remove(patty);
        for (const id of ['patty', 'cheese', 'bun']) {
          item(id, -0.98, bun.pos.y + 0.12 + bun.stack.length * 0.02, 1.63);
          run(0.7);
        }
        S.doors.find((d) => d.name === 'lever').toggle();
        run(3);
        item('soup', 0.72, 1.02, 3.45);
        run(0.4);
        game.stations.buttons.find((b) => b.hint === 'microwave').press();
        run(5);
        return { cook, fries: game.items.all.some((i) => i.def.id === 'fries' && i.fried), coffee: [cup.fill, cup.level], stack: bun.stack.map((i) => i.def.id), soup: game.items.all.some((i) => i.def.id === 'soup' && i.pos.z > 3.4 && i.pos.x > 0.4 && i.pos.x < 1.1), bad: sane() };
      });
      assert(r.cook > 0.7 && r.cook < 1.6, `patty cooked to ${r.cook}`);
      assert(r.fries, 'potato became fries');
      assert.equal(r.coffee[0], 'coffee');
      assert(r.coffee[1] > 0.9);
      assert.deepEqual(r.stack, ['patty', 'cheese', 'bun']);
      assert(!r.soup, 'microwaved tin exploded');
      assert.equal(r.bad, '');
    },
  },
  {
    name: 'humans: snark, then a fight, then out for the night',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.tanner, 1, []);
        run(60, () => d.current === b && b.asked === 2);
        const said = [];
        const say = game.ui.say.bind(game.ui);
        game.ui.say = (w, t, ...x) => (said.push(t), say(w, t, ...x));
        const phases = [];
        for (let i = 0; i < 4 && b.phase !== 'fight'; i++) {
          punch(b.c, 1, 3);
          run(1.3);
          phases.push(b.phase);
        }
        const hurt = run(20, () => game.player.health < 100);
        for (let i = 0; i < 30 && !b.c.out; i++) {
          punch(b.c, 0, 5);
          run(0.4);
        }
        run(1);
        return { said, phases, hurt, out: b.c.out, tonight: [...d.koTonight], bad: sane() };
      });
      assert(r.said.length >= 3, 'complained along the way');
      assert.equal(r.phases[0], 'wait', 'one tap is not a war');
      assert.equal(r.phases.at(-1), 'fight');
      assert(r.hurt >= 0, 'landed a punch on the player');
      assert(r.out);
      assert.deepEqual(r.tonight, ['tanner']);
      assert.equal(r.bad, '');
    },
  },
  {
    name: 'throwing people through glass, wall and shelf',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const out = {};
        for (const [what, x, z, vx, vz] of [['glass', 1.3, -3, 0.2, -7], ['wall', 4.2, 1.2, 7, 0], ['shelf', 0.6, -2, 7, 0]]) {
          const c = d.visit(PEOPLE_BY_ID.chad, 0, []).c;
          c.pos.set(x, 0, z);
          c.morph(c.rig.look, {});
          run(0.3);
          const walls = game.store.walls.filter((w) => w.broken).length;
          const shelves = game.store.furn.filter((f) => f.broken || f.loose).length;
          c.letGo(new THREE.Vector3(vx, 1, vz));
          run(1.2);
          out[what] = [game.store.walls.filter((w) => w.broken).length - walls, game.store.furn.filter((f) => f.broken || f.loose).length - shelves];
          game.cast.clear();
        }
        d.repairAll();
        return { ...out, left: game.store.walls.filter((w) => w.broken).length + game.store.furn.filter((f) => f.broken || f.loose).length, bad: sane() };
      });
      assert(r.glass[0] > 0, 'window broke');
      assert(r.wall[0] > 0, 'wall broke');
      assert(r.shelf[1] > 0, 'shelf went over');
      assert.equal(r.left, 0, 'repair put everything back');
      assert.equal(r.bad, '');
    },
  },
  {
    name: 'monsters: every kind can hurt you and be beaten',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const res = {};
        for (const id of ['ghoul', 'ghost', 'trench', 'gremlin', 'long', 'copycat', 'boss']) {
          sandbox();
          const m = game.cast.monster(id, { x: 0, z: -3 });
          // Look away: copycats only move when nobody is watching.
          stand(0, 2.72, id === 'copycat' ? Math.PI : 0);
          const hit = run(40, () => game.player.health < 100);
          game.player.health = 1e6;
          let n = 0;
          for (; n < 120 && m.alive && !m.out; n++) {
            punch(m, n % 2, 4);
            run(0.35);
          }
          res[id] = { hit, n, beaten: m.out || !m.alive, bad: sane() };
        }
        return res;
      });
      for (const [id, m] of Object.entries(r)) {
        assert(m.hit >= 0, `${id} never landed a hit`);
        assert(m.beaten, `${id} would not go down`);
        assert.equal(m.bad, '', id);
      }
      return Object.entries(r).map(([k, m]) => `${k}:${m.n}`).join(' ');
    },
  },
  ...[0, 1, 2, 3, 4, 5, 6, 10, 12, 13, 15, 16].map((k) => [k % 10, k >= 10]).map(([n, hard]) => ({
    name: `story night ${n + 1} plays through${hard ? ' on hard, slowly' : ''}`,
    query: hard ? '&low' : '',
    run: async (page) => {
      const r = await page.evaluate(([n, hard]) => {
        const d = game.director;
        d.save.night = 6;
        d.save.hard = hard;
        let taken = 0;
        let peak = 0;
        let overlap = 0;
        // On hard, fights drag on for twenty seconds each, so everything piles up.
        const since = new Map();
        const ripe = (m) => (since.has(m) || since.set(m, game.time), !hard || game.time - since.get(m) > 20);
        d.startNight(n);
        const said = [];
        const an = game.ui.announce.bind(game.ui);
        game.ui.announce = (a, b, ...x) => (said.push(a), an(a, b, ...x));
        let last = 0;
        const t = run(900, (t) => {
          taken += 100 - game.player.health;
          game.player.health = 100;
          peak = Math.max(peak, game.cast.active.length);
          const c = d.current;
          if (d.state === 'call') {
            const ph = game.items.all.find((i) => i.def.id === 'phone');
            if (t > 3 && !ph.held) game.player.hands[0].holdItem(ph, true);
          } else if (game.player.hands[0].grip) game.player.hands[0].let();
          if (c && !c.v.disguise && c.phase === 'wait' && c.asked === 2 && c.t > 4) {
            // Serve the right food, cooked. The kitchen has its own test.
            for (const f of c.order.food) {
              const R = { burger: ['bun', 'patty', 'bun'], cheeseburger: ['bun', 'patty', 'cheese', 'bun'], works: ['bun', 'patty', 'cheese', 'lettuce', 'tomato', 'bun'], hotdog: ['hbun', 'sausage'], dogsauce: ['hbun', 'sausage'], fries: ['fries'] }[f];
              if (!R) {
                const cup = item('cup', -0.52, 1.0, 1.63);
                cup.fill = f;
                cup.level = 1;
              } else R.slice(1).reduce((y, id) => (item(id, -0.8, y, 1.63).cook = 1.1, run(0.4), y + 0.03), (item(R[0], -0.8, 1.0, 1.63), run(0.4), 1.1));
            }
            for (const it of c.brought) game.stations.scan(it);
            run(0.2);
            d.bell();
          }
          if (t - last > 0.5) {
            last = t;
            for (const m of game.cast.monsters) if (ripe(m)) punch(m, 0, 4.5);
            if (game.cast.monsters.length && game.cast.customers.length) overlap += 0.5;
          }
          return d.state === 'summary';
        });
        return { t, cash: d.save.cash, state: d.state, stats: d.stats, grade: (hard ? d.save.hardGrades : d.save.grades)[n], other: (hard ? d.save.grades : d.save.hardGrades)[n], taken, peak, overlap, said, board: d.board.open, bad: sane(), beats: [d.beat, d.plan.beats.length] };
      }, [n, hard]);
      assert(r.t > 0, `stuck in ${r.state} at beat ${r.beats}: ${JSON.stringify(r.stats)}`);
      assert(r.said.includes('1:00 AM'));
      assert(r.board, 'receipt is up');
      assert(r.grade, 'graded');
      assert(!r.other, 'only the report card being played');
      assert.equal(r.bad, '');
      return `${(r.t / 60).toFixed(1)} min, grade ${r.grade}, took home $${r.cash}, served ${r.stats.served}, walkouts ${r.stats.walkouts}, monsters ${r.stats.monstersOut}, damage taken ${r.taken.toFixed(0)}, humans out ${r.stats.humansOut}, most characters ${r.peak}, serving during fights ${r.overlap.toFixed(0)}s`;
    },
  })),
  {
    name: 'regress: a top bun lands whichever of the two buns the physics names first',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        return [0, 1].map((flip) => {
          const base = item('bun', -0.98, 1.0, 1.63);
          run(0.6);
          item('patty', -0.98, base.pos.y + 0.12, 1.63);
          run(0.7);
          const top = item('bun', -0.98, base.pos.y + 0.09, 1.63);
          top.ent.pv.set(0, -1.6, 0);
          base.ent.pv.set(0, 0, 0);
          if (flip) onContact(top.ent, base.ent);
          else onContact(base.ent, top.ent);
          const got = base.stack.map((i) => i.def.id);
          game.items.remove(base);
          if (!top.gone) game.items.remove(top);
          return got;
        });
      });
      assert.deepEqual(r, [['patty', 'bun'], ['patty', 'bun']]);
    },
  },
  {
    name: 'kitchen: doors, dials and the light switch all do something',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        run(0.5);
        const S = game.stations;
        const out = {};
        const [micro, cup] = S.doors;
        const start = S.buttons.find((b) => b.hint === 'microwave');
        // Is there anything solid between the player and what is inside?
        const seen = (x, y) => game.physics.cast({ x, y, z: 3.0 }, { x: 0, y: 0, z: 1 }, 0.6, 0xffffffff)?.ent?.type ?? 'nothing';
        out.shut = [micro.open, seen(0.72, 1.12), seen(-0.4, 0.25)];
        micro.toggle();
        cup.toggle();
        run(1.5);
        out.open = [micro.open, seen(0.72, 1.12), seen(-0.4, 0.25)];
        // It shuts itself to run, and stops if you open it half way.
        start.press();
        run(1);
        out.cooking = [micro.open, S.micro.on];
        micro.toggle();
        run(0.5);
        out.peeked = [micro.open, S.micro.on];
        // Grill: off means off, once it has cooled.
        S.grill.press();
        run(5);
        const patty = item('patty', -0.72, 1.12, 3.43);
        run(4);
        out.cold = patty.cook;
        S.grill.press();
        run(4);
        out.hot = patty.cook;
        S.fryer.press();
        run(5);
        const potato = item('potato', 0.17, 1.2, 3.43);
        run(4);
        out.soggy = [potato.heat, potato.gone];
        S.fryer.press();
        run(7);
        out.fries = game.items.all.some((i) => i.def.id === 'fries' && i.fried);
        S.buttons.find((b) => b.hint === 'lights').press();
        run(1);
        out.dark = game.store.switched;
        // Everything for a meal is within arm's length of one spot or a step to the left of it.
        const from = [[-0.45, 1.4, 3.05], [0.45, 1.4, 3.05]];
        const reach = (p) => Math.min(...from.map(([x, y, z]) => Math.hypot(p.x - x, p.y - y, p.z - z)));
        out.reach = Math.max(...S.bins.map((b) => reach(b.pos)), ...S.buttons.filter((b) => ['microwave', 'coffee', 'cola', 'slush'].includes(b.hint)).map((b) => reach(b.pos)));
        S.grill.set(false);
        game.director.startNight(0);
        run(0.2);
        out.reset = [S.grill.on, S.fryer.on, game.store.lightsOn, S.doors.some((d) => d.open)];
        out.bad = sane();
        return out;
      });
      assert.deepEqual(r.shut, [false, 'static', 'static']);
      assert.equal(r.open[0], true);
      assert.equal(r.open[2], 'item', 'the cupboard has things in it');
      assert.deepEqual(r.cooking, [false, true]);
      assert.deepEqual(r.peeked, [true, false]);
      assert.equal(r.cold, 0, 'nothing cooks on a cold grill');
      assert(r.hot > 0.15, `cooked ${r.hot}`);
      assert.deepEqual(r.soggy, [0, false]);
      assert(r.fries);
      assert(r.dark < 0.05);
      assert(r.reach < 0.9, `${r.reach} m away`);
      assert.deepEqual(r.reset, [true, true, true, false]);
      assert.equal(r.bad, '');
    },
  },
  {
    name: 'xr: pull the microwave open, push it shut, turn the grill off',
    xr: true,
    run: async (page) => {
      await page.click('#vr');
      await page.waitForFunction(() => window.game.renderer.xr.isPresenting && window.game.director.board.open, null, { timeout: 30000 });
      const r = await page.evaluate(async () => {
        const g = window.game;
        const p = g.player;
        const session = g.renderer.xr.getSession();
        const frames = async (n) => {
          for (let i = 0; i < n; i++) await new Promise((ok) => session.requestAnimationFrame(ok));
        };
        const pad = device.controllers.right;
        const put = async (v, n = 2) => {
          const w = p.input.hands[1].p;
          const l = p.rig.worldToLocal(v.clone());
          pad.position.set(l.x + pad.position.x - w.x, l.y + pad.position.y - w.y, l.z + pad.position.z - w.z);
          await frames(n);
        };
        device.position.set(0, 1.65, 0);
        const d = g.director;
        d.startSandbox();
        d.box.customers = d.box.monsters = false;
        d.gap = 1e9;
        await frames(10);
        const door = g.stations.doors[0];
        const at = (a, r, out = 0) => new THREE.Vector3(door.at.x + Math.cos(a) * r + Math.sin(a) * out, door.at.y, door.at.z - Math.sin(a) * r - Math.cos(a) * out);
        const log = {};
        await put(door.handle(new THREE.Vector3()).add({ x: 0, y: 0, z: -0.02 }), 12);
        pad.updateButtonValue('squeeze', 1);
        await frames(4);
        log.grip = p.hands[1].grip?.t;
        for (let a = 0.05; a < 1.7; a += 0.05) await put(at(a, 0.515, 0.035));
        log.pulled = door.angle;
        pad.updateButtonValue('squeeze', 0);
        await frames(20);
        log.stays = door.angle;
        // Round the far side and shove it home with an open hand.
        await put(at(door.angle + 0.5, 0.4), 12);
        for (let a = door.angle + 0.4; a > 0.05; a -= 0.05) await put(at(a, 0.4, 0));
        await frames(30);
        log.shut = door.angle;
        const dial = g.stations.grill;
        log.was = dial.on;
        await put(dial.pos.clone().add({ x: 0, y: 0, z: -0.3 }), 12);
        for (let z = 0.28; z > 0.03; z -= 0.02) await put(dial.pos.clone().add({ x: 0, y: 0, z: -z }), 1);
        await frames(6);
        log.now = dial.on;
        return log;
      });
      assert.equal(r.grip, 'door');
      assert(r.pulled > 1.3, `pulled to ${r.pulled}`);
      assert(r.stays > 1.2, `stayed at ${r.stays}`);
      assert(r.shut < 0.2, `pushed to ${r.shut}`);
      assert.deepEqual([r.was, r.now], [true, false]);
      return JSON.stringify(r);
    },
  },
  {
    name: 'shop: wages buy a bat, it hangs there every night, and it hurts',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = game.director;
        const press = (label) => {
          const k = d.board.keys.find((k) => k.choice?.label === label && !k.choice.off);
          if (!k) return false;
          k.pop = 0;
          k.press();
          run(0.5);
          return true;
        };
        const wall = () => game.items.all.filter((i) => ['bat', 'club', 'crowbar', 'katana', 'sledge'].includes(i.def.id)).map((i) => i.def.id).sort();
        const out = {};
        d.startNight(0);
        run(0.3);
        out.before = wall();
        d.openShop('');
        // The store in ruins, some money in the drawer and a note still on the counter.
        d.stats.served = 4;
        d.stats.scoreSum = 380;
        d.damage(9000, 'Everything');
        d.bank(18);
        item('cash', 0.1, 1.05, 1.5).value = 7.5;
        run(0.2);
        d.summary(false);
        run(0.5);
        out.grade = d.save.grades[0];
        out.cash = d.save.cash;
        press('WEAPONS');
        out.dear = press('SLEDGEHAMMER');
        out.bought = press('THE BAT');
        out.twice = press('THE BAT');
        out.after = [d.save.cash, wall()];
        press('BACK');
        out.next = press('NIGHT 2');
        out.night2 = wall();
        out.saved = JSON.parse(Object.values({ ...localStorage }).find((x) => x.includes('owned'))).owned;
        d.startSandbox();
        d.box.customers = d.box.monsters = false;
        d.gap = 1e9;
        run(0.3);
        out.sandbox = wall();
        // Every one of them can be taken down and swung.
        out.hits = out.sandbox.map((id) => {
          const m = game.cast.monster('ghoul', { x: 0, z: -2 });
          run(0.5);
          const it = game.items.all.find((i) => i.def.id === id);
          const h = game.player.hands[1];
          h.holdItem(it, true);
          run(0.2);
          const hp = m.hp;
          it.pos.copy(m.rig.pos[1]).z += 0.3;
          it.ent.pv.set(0, 0, -6);
          h.vel.set(0, 0, -6);
          onContact(it.ent, m.rig.ents ? m.rig.ents[1] : m.ents[1]);
          const dealt = hp - m.hp;
          h.let();
          m.poof(0xffffff);
          run(0.2);
          return [id, Math.round(dealt)];
        });
        out.bad = sane();
        return out;
      });
      assert.deepEqual(r.before, [], 'no free bat');
      assert.equal(r.grade, 'S', 'the mess is insured');
      assert.equal(r.cash, 25.5, 'money in the drawer and on the counter, less nothing');
      assert.equal(r.dear, false, 'cannot afford it');
      assert.equal(r.bought, true);
      assert.equal(r.twice, false, 'already bought');
      assert.deepEqual(r.after, [5.5, ['bat']]);
      assert(r.next);
      assert.deepEqual(r.night2, ['bat']);
      assert.deepEqual(r.saved, ['bat']);
      assert.equal(r.sandbox.length, 5, 'sandbox has the lot');
      for (const [id, dealt] of r.hits) assert(dealt > 8, `${id} did ${dealt}`);
      assert.equal(r.bad, '');
      return r.hits.map((h) => h.join(' ')).join(', ');
    },
  },
  {
    name: 'shop: smashed shopping is not held against you',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.tanner, 2, []);
        run(60, () => d.current === b && b.asked === 2);
        for (const it of b.brought) game.items.remove(it);
        const v = b.ring();
        return { score: v?.score, bill: v?.bill, remarks: v?.remarks };
      });
      assert(r.score >= 95, JSON.stringify(r));
      assert.equal(r.bill, 0);
    },
  },
  {
    name: 'radio: songs change by themselves, with a smack, and when a fight starts',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        game.sfx.start();
        run(0.5);
        const heard = new Set();
        const moods = [game.sfx.playing.mood];
        for (let i = 0; i < 6; i++) {
          heard.add(game.sfx.playing.name);
          run(0.8);
          d.smackRadio();
        }
        const m = game.cast.monster('ghoul', { x: 0, z: -3 });
        run(0.3);
        moods.push(game.sfx.playing.mood);
        m.poof(0xffffff);
        run(1);
        moods.push(game.sfx.playing.mood);
        run(5);
        moods.push(game.sfx.playing.mood);
        game.cast.monster('boss', { x: 0, z: -3 });
        run(0.3);
        moods.push(game.sfx.playing.mood);
        return { heard: heard.size, moods };
      });
      assert.equal(r.heard, 6);
      assert.deepEqual(r.moods, ['shop', 'fight', 'fight', 'shop', 'boss']);
    },
  },
  {
    name: 'regress: body vanishes from a moving hand',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const h = game.player.hands[1];
        const grab = () => {
          const c = d.visit(PEOPLE_BY_ID.chad, 0, []).c;
          run(0.2);
          h.holdChar(c, 0, c.rig.pos[0]);
          h.vel.set(0, 0, -4);
          return c;
        };
        // Despawned while being swung about.
        grab().poof(0xffffff);
        h.drive(1 / 72);
        run(0.3);
        // Everyone cleared away while one of them is in hand, straight into a new night.
        grab();
        d.startNight(0);
        run(0.5);
        return { grip: h.grip, bad: sane() };
      });
      assert.equal(r.grip, null);
      assert.equal(r.bad, '');
    },
  },
  {
    name: 'regress: customer dropped behind the counter climbs back out',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        game.player.rig.position.set(-1.6, 0, 3);
        const b = d.visit(PEOPLE_BY_ID.priya, 1, []);
        run(3);
        b.c.pos.set(0.6, 0, 2.7);
        b.c.morph(b.c.rig.look, {});
        const served = run(60, () => b.phase === 'wait' && !b.c.inPit);
        return { served, phase: b.phase };
      });
      assert(r.served > 0, `stuck in ${r.phase}`);
    },
  },
  {
    name: 'regress: a queue that cannot move gives up',
    run: async (page) => {
      const gone = await page.evaluate(() => {
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.priya, 0, ['coffee']);
        run(30, () => b.phase === 'queue');
        // Hold them off the front spot, the way a fridge on the floor would.
        const near = b.c.near.bind(b.c);
        b.c.near = (q, r) => r !== 0.22 && near(q, r);
        return run(200, () => b.phase === 'leave');
      });
      assert(gone > 0, 'still queueing');
    },
  },
  {
    name: 'regress: one-hit disguise is revealed, not left as a corpse',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const b = game.cast.impostor('ghoul', 0, ['hotdog']);
        run(60, () => d.current === b);
        b.c.hit(1, 80, { x: 0, y: 0.1, z: -1 }, 1.2, 'item');
        run(0.5);
        return { name: b.c.name, monsters: game.cast.monsters.length, current: d.current };
      });
      assert.equal(r.name, 'GHOUL');
      assert.equal(r.monsters, 1);
      assert.equal(r.current, null);
    },
  },
  {
    name: 'regress: nothing left floating after a customer goes',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.priya, 1, []);
        run(60, () => d.current === b && b.asked === 2);
        d.bell();
        run(60, () => !b.c.alive);
        const bags = game.items.all.filter((i) => i.def.id === 'bag').length;
        const c = d.visit(PEOPLE_BY_ID.tanner, 2, []);
        run(60, () => c.bag.length > 0);
        game.cast.clear();
        return { bags, carried: game.items.all.filter((i) => i.carrier).length };
      });
      assert.deepEqual(r, { bags: 0, carried: 0 });
    },
  },
  {
    name: 'regress: leaving the page stops the shift',
    run: async (page) => {
      const r = await page.evaluate(() => {
        game.director.startNight(4);
        game.director.state = 'shift';
        run(1);
        game.director.blackUntil = game.time + 5;
        const t = game.time;
        document.getElementById('landing').hidden = false;
        run(10);
        const idle = game.time - t;
        document.getElementById('landing').hidden = true;
        game.director.toggleMenu();
        run(10);
        return { idle, paused: game.time - t, dark: game.time < game.director.blackUntil };
      });
      assert.equal(r.idle, 0);
      assert.equal(r.paused, 0);
      assert(r.dark, 'blackout waited out in the menu');
    },
  },
  {
    name: 'regress: nobody misses the instructions, and dropping the phone does not hang up',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = game.director;
        const find = () => game.items.all.find((i) => i.def.id === 'phone');
        d.startNight(0);
        run(3);
        const out = { pointsAt: d.guide.step?.text, near: Math.hypot(d.guide.step.at.x - find().pos.x, d.guide.step.at.z - find().pos.z) < 0.05 };
        // Never answered: Dale talks anyway.
        run(30, () => d.callLine >= 0);
        out.unanswered = [d.state, d.callLine >= 0];
        // Picked up, then dropped on the floor: still talking.
        d.startNight(0);
        run(3);
        game.player.hands[0].holdItem(find(), true);
        run(1);
        find().ent.body.setTranslation({ x: -1, y: 1.2, z: 2.6 }, true);
        game.player.hands[0].let();
        run(2);
        out.dropped = d.state;
        // The bell skips the rest.
        d.bell();
        out.bell = d.state;
        // Putting it back hangs up.
        d.startNight(0);
        run(3);
        const home = find().pos.clone();
        game.player.hands[0].holdItem(find(), true);
        run(0.5);
        find().ent.body.setTranslation({ x: -1, y: 1.4, z: 2.6 }, true);
        run(0.1);
        const lifted = d.lifted;
        find().ent.body.setTranslation(home, true);
        find().ent.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        game.player.hands[0].let();
        run(0.4);
        out.cradle = [lifted, d.state];
        return out;
      });
      assert.deepEqual(r, { pointsAt: 'PICK UP THE PHONE', near: true, unanswered: ['call', true], dropped: 'call', bell: 'shift', cradle: [true, 'shift'] });
    },
  },
  {
    name: 'regress: one item waved over the scanner is one sale, two items are two',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        const pass = (it) => {
          for (const x of [0.42, 0.0, 0.42, 0.0]) {
            it.ent.body.setTranslation({ x, y: 1.05, z: 1.64 }, true);
            it.ent.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            run(0.4);
          }
        };
        const a = item('chips', 0, 1.3, 1.64);
        pass(a);
        const one = game.stations.scans.length;
        const b = item('chips', 0, 1.3, 1.64);
        pass(b);
        return [one, game.stations.scans.length];
      });
      assert.deepEqual(r, [1, 2]);
    },
  },
  {
    name: 'regress: nobody takes offence at being brushed past, or at what they bumped themselves',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.doug, 0, []);
        b.v.patienceMul = 50;
        run(60, () => d.current === b && b.asked === 2);
        const c = b.c;
        const chest = () => c.rig.pos[1].clone();
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        // A box they walked into springs back at them.
        const it = item('soup', c.pos.x, 1.2, c.pos.z + 0.6);
        const bounce = (v) => {
          it.ent.body.setTranslation(chest().add(V(0, 0, 0.1 * c.rig.dims.s * c.rig.dims.girth + 0.12)), true);
          it.ent.body.setLinvel(V(0, 0, v), true);
        };
        bounce(-1);
        run(0.35);
        const touched = game.time - it.nudgedAt < 1;
        bounce(-6);
        run(0.3);
        const own = b.hits;
        // The same box, thrown at them, does count.
        const h = game.player.hands[0];
        h.holdItem(it, true);
        h.let();
        bounce(-8);
        run(0.3);
        const thrown = b.hits;
        // Out of the way, or it can catch their foot again and be the last straw.
        game.items.remove(it);
        run(2);
        // An open hand at reaching speed, then a fist at the same speed.
        const swing = (squeeze, flip) => {
          const n = b.hits;
          h.squeeze = squeeze;
          h.vel.set(0, 0, -1.9);
          // Either way round: the physics engine does not promise an order.
          const pair = [{ type: 'char', ref: c, part: 1 }, { type: 'hand', ref: h }];
          onContact(...(flip ? pair.reverse() : pair));
          return b.hits - n;
        };
        return { touched, own, thrown, reach: swing(0), fist: swing(1), flipped: (run(0.5), swing(1, true)) };
      });
      assert.deepEqual(r, { touched: true, own: 0, thrown: 1, reach: 0, fist: 1, flipped: 1 });
    },
  },
  {
    name: 'difficulty: customers keep coming, and can be served, in the middle of a fight',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = game.director;
        const night = (n, hard) => {
          d.save.hard = hard;
          d.startNight(n);
          run(2);
          d.openShop('');
          // Nothing left in the script: anybody who turns up came because of the fight.
          d.beat = d.plan.beats.length;
          const m = game.cast.monster('ghoul', { x: 3.5, z: -3 });
          m.hp = m.maxHp = 1e6;
          let served = 0;
          run(75, () => {
            game.player.health = 100;
            const c = d.current;
            if (c && c.asked === 2 && c.t > 4) {
              for (const f of c.order.food) {
                if (f === 'fries') item('fries', -0.98, 1.02, 1.63);
                else Object.assign(item('cup', -0.98, 1.02, 1.63), { fill: f, level: 1 });
              }
              run(0.3);
              d.bell();
              if (m.alive && !m.out) served = d.stats.served;
            }
            return served >= 2;
          });
          return served;
        };
        return { first: night(0, false), fifth: night(4, false), hard: night(0, true), bad: sane() };
      });
      assert.deepEqual(r, { first: 0, fifth: 2, hard: 2, bad: '' });
    },
  },
  {
    name: 'difficulty: a good impostor passes for a stranger until the monitor, the gun or its own nerve gives it away',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = { shout: [], names: new Set() };
        const say = game.ui.say.bind(game.ui);
        const lines = [];
        game.ui.say = (w, t, ...x) => (lines.push(t), say(w, t, ...x));
        const go = () => {
          const d = sandbox();
          d.tune = { ...d.tune, sly: 1 };
          const b = d.sendImpostor('ghoul', 1, []);
          run(60, () => b.asked === 2);
          return [d, b];
        };
        for (let k = 0; k < 4; k++) {
          const [, b] = go();
          out.names.add(b.c.name);
          run(6);
        }
        // Nothing it says before it breaks gives it away, and it glows on the monitor.
        out.shout = lines.filter((t) => t.length > 3 && t === t.toUpperCase());
        // Scanned: a bonus, and time to get ready.
        let [d, b] = go();
        out.eyes = b.c.eyes;
        const pay = d.stats.pay;
        // Once could be an accident. Twice is an accusation.
        b.scanned();
        run(1);
        out.nervous = [d.stats.pay - pay, b.phase];
        b.scanned();
        out.bonus = d.stats.pay - pay;
        out.warned = run(5, () => game.cast.monsters.length > 0) > 1.8;
        // Left alone: it picks its moment, and comes straight over.
        [d, b] = go();
        b.expose();
        out.sprung = run(5, () => game.cast.monsters.length > 0) < 1.2;
        const m = game.cast.monsters[0];
        const quick = run(9, () => m.inPit);
        out.over = quick > 0 && quick < 3.5;
        // A real stranger does not enjoy being scanned, and does not explode.
        d = sandbox();
        const p = d.visit(d.stranger(), 1, []);
        run(60, () => p.asked === 2);
        const patience = p.patience;
        p.scanned();
        run(4);
        out.innocent = [patience - p.patience > 0.1, game.cast.monsters.length, p.c.eyes];
        out.names = out.names.size > 1;
        return out;
      });
      assert.deepEqual(r, { shout: [], names: true, eyes: true, nervous: [0, 'wait'], bonus: 5, warned: true, sprung: true, over: true, innocent: [true, 0, false] });
    },
  },
  {
    name: 'clues: odd talk and no masks slipping, no reflection, cold skin, and the wrong hands',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = {};
        const lines = [];
        const say = game.ui.say.bind(game.ui);
        game.ui.say = (w, t, ...x) => (lines.push([w, t]), say(w, t, ...x));
        const wait = (sly) => {
          const d = sandbox();
          d.tune = { ...d.tune, sly };
          lines.length = 0;
          const b = d.sendImpostor('ghoul', 1, []);
          run(60, () => b.asked === 2);
          const h = d.visit(PEOPLE_BY_ID.doug, 1, []);
          run(6);
          return [b, h, d];
        };
        // Until the fight starts nobody pulls a face, and what it says gets stranger without shouting.
        for (const sly of [0, 1]) {
          const [b] = wait(sly);
          let faces = 0;
          let odd = 0;
          let watched = 0;
          let n = 0;
          run(16, () => {
            if (b.phase !== 'wait') return true;
            n++;
            faces += b.c.acting === 'twitch' || b.c.mood === 'wrong';
            watched += b.c.tells.still || b.c.tells.mute || b.c.tells.sideways || b.c.tells.crook > 0.1;
          });
          odd = lines.filter(([w, t]) => w === b.c && b.told.includes(t)).length;
          out[sly ? 'sly' : 'plain'] = [n > 72 * 10, faces, odd > 0, watched > n / 3];
        }
        const [b, h, d] = wait(1);
        out.temp = [b.c.temp < 25, h.c.temp > 35 && h.c.temp < 38];
        // The mirror behind the counter shows one of them.
        const eye = new THREE.Layers();
        eye.set(4);
        out.mirror = [b, h].map((x) => x.c.rig.mesh.layers.test(eye));
        // The cameras show both.
        eye.set(3);
        out.monitor = [b, h].map((x) => x.c.rig.mesh.layers.test(eye));
        const C = game.stations.clues;
        out.left = C.prints.length > 1 && C.prints.every((p) => p.wrong && p.who === b);
        const at = C.prints.find((p) => !p.on).at;
        const shown = () => C.marks.map((m) => (m.visible ? m.count : 0));
        const from = at.clone().add({ x: 0.1, y: 0.4, z: 0.5 });
        C.update(0.1);
        out.dark = shown();
        C.shine(from, at.clone().sub(from).normalize());
        C.update(0.01);
        out.lit = shown()[1] > 0 && shown()[0] === 0;
        out.bad = sane();
        return out;
      });
      assert.deepEqual(r, { plain: [true, 0, true, true], sly: [true, 0, true, true], temp: [true, true], mirror: [false, true], monitor: [true, true], left: true, dark: [0, 0], lit: true, bad: '' });
    },
  },
  {
    name: 'cameras: it walks in when nobody watches, and backs off when somebody does',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = {};
        const d = sandbox();
        d.box.monsters = true;
        d.box.heat = 100;
        d.nextFoe = 1e9;
        d.tune = { ...d.tune, stalk: 1 };
        const s = d.stalker;
        const C = game.stations.cameras;
        const flip = () => game.stations.buttons.find((b) => b.hint === 'next camera').press();
        const look = (at) => {
          const p = new THREE.Vector3();
          C.screen.getWorldPosition(p);
          stand(0.95, 2.45);
          const d = (at ?? p).sub(game.player.head);
          stand(0.95, 2.45, Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)));
        };
        s.reset(0);
        const send = (at) => {
          s.reset(0);
          run(0.1);
          s.at = at;
          s.near = 0.6;
        };
        // On the wrong camera, looking at the screen does nothing.
        C.view = 0;
        send(1);
        const eyes = (secs, stop) => run(secs, () => (look(), stop?.()));
        eyes(3);
        out.wrong = s.near > 0.6;
        const names = [C.view];
        for (let i = 0; i < 3; i++) flip(), run(0.5), names.push(C.view);
        out.flips = names;
        flip();
        run(0.4);
        out.gone = eyes(6, () => !s.at) > 1;
        // The other one, on the right camera, with your back to it.
        send(2);
        C.view = 2;
        const count = game.cast.monsters.length;
        run(40, () => (stand(0, 2.6, Math.PI), !s.at));
        out.inside = [s.at, game.cast.monsters.length - count];
        out.bad = sane();
        return out;
      });
      assert.deepEqual(r, { wrong: true, flips: [0, 1, 2, 0], gone: true, inside: [null, 1], bad: '' });
    },
  },
  {
    name: 'brawl: monsters hang loose the whole time and still stay on their feet',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = {};
        for (const id of ['ghoul', 'long', 'gremlin', 'trench', 'copycat', 'boss']) {
          sandbox();
          stand(0, 2.72, id === 'copycat' ? Math.PI : 0);
          const m = game.cast.monster(id, { x: 0, z: -2.5 });
          m.brain.think = () => {};
          m.goTo(null);
          run(2);
          let limp = 0;
          let n = 0;
          let falls = 0;
          let was = m.body;
          let lo = 9;
          let hi = -9;
          run(12, () => {
            n++;
            limp += m.rig.muscle.slice(2).reduce((a, x) => a + x, 0) / 8;
            const x = m.rig.pos[1].x - m.rig.pos[0].x;
            lo = Math.min(lo, x);
            hi = Math.max(hi, x);
            falls += m.body !== 'up' && was === 'up';
            was = m.body;
          });
          out[id] = [+(limp / n).toFixed(2), +(hi - lo).toFixed(2), falls];
        }
        return out;
      });
      for (const [id, [limp, sway, falls]] of Object.entries(r)) {
        assert(limp < 0.62, `${id} is ${limp} stiff`);
        assert(sway > 0.08, `${id} sways ${sway} m`);
        assert.equal(falls, 0, `${id} fell over by itself`);
      }
      return JSON.stringify(r);
    },
  },
  {
    name: 'difficulty: fakes a swing then lands a real one, and gangs spread out',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        d.tune = { ...d.tune, feint: 1 };
        const m = game.cast.monster('ghoul', { x: 0, z: -2 });
        stand(0, 0, 0);
        let fakes = 0;
        const cancel = m.cancel.bind(m);
        m.cancel = () => (fakes++, cancel());
        game.player.health = 1e6;
        run(15);
        const hurt = 1e6 - game.player.health;
        sandbox();
        stand(0, -1, 0);
        const gang = [0, 1, 2].map((i) => game.cast.monster('ghoul', { x: -0.6 + i * 0.6, z: -4 }));
        game.player.health = 1e6;
        run(9);
        const dirs = gang.map((c) => Math.atan2(c.pos.x - game.player.pos.x, c.pos.z - game.player.pos.z));
        const gap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
        return { fakes: fakes > 1, hits: hurt > 15, spread: Math.max(gap(dirs[0], dirs[1]), gap(dirs[0], dirs[2]), gap(dirs[1], dirs[2])) };
      });
      assert(r.fakes && r.hits, JSON.stringify(r));
      assert(r.spread > 1.4, `the gang stood within ${r.spread.toFixed(2)} radians`);
    },
  },
  {
    name: 'regress: customers do not blame you for what a monster threw, and go round whoever is stuck',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        const b = d.visit(PEOPLE_BY_ID.doug, 0, ['coffee']);
        run(60, () => b.asked === 2);
        const throwAt = (byMonster) => {
          const it = item('soup', 0, 1.2, 0);
          it.notTheirFault = byMonster;
          const n = b.hits;
          it.ent.body.setTranslation(b.c.rig.pos[1].clone().add(V(0, 0, 0.4)), true);
          it.ent.body.setLinvel(V(0, 0, -8), true);
          run(0.4);
          const blamed = b.hits > n;
          game.items.remove(it);
          run(3);
          return blamed;
        };
        const blame = [throwAt(true), throwAt(false)];
        sandbox();
        // The front of the queue cannot get to the counter: held in place across the shop.
        const slow = d.visit(PEOPLE_BY_ID.tanner, 0, ['coffee']);
        run(60, () => d.queue[0] === slow);
        const next = d.visit(PEOPLE_BY_ID.rosa, 0, ['coffee']);
        run(60, () => {
          slow.c.pos.set(3.2, 0, -1.5);
          return d.current === next;
        });
        return { blame, past: d.current === next };
      });
      assert.deepEqual(r, { blame: [false, true], past: true });
    },
  },
  {
    name: 'regress: a shelf propped across the only way through gets climbed over',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = [];
        for (const who of ['marcus', 'gertrude']) {
          const d = sandbox();
          const b = d.visit(PEOPLE_BY_ID[who], 1, []);
          run(60, () => b.phase === 'browse');
          b.stand = { x: 2.5, z: -1.6 };
          // Knocked over in a fight, and come to rest leaning on the counter.
          const f = game.store.furn.filter((x) => x.kind === 'gondola').sort((p, q) => Math.hypot(p.rect.x - 1.9, p.rect.z + 0.1) - Math.hypot(q.rect.x - 1.9, q.rect.z + 0.1))[0];
          f.loosen();
          const up = new THREE.Vector3(-0.62, 0.69, -0.37).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
          f.ent.body.setTranslation(new THREE.Vector3(2.47, 0.38, 0.23), true);
          f.ent.body.setRotation(q, true);
          f.ent.body.lockTranslations(true, true);
          f.ent.body.lockRotations(true, true);
          out.push(run(40, () => b.asked > 0) > 0);
          f.ent.body.lockTranslations(false, true);
          f.ent.body.lockRotations(false, true);
        }
        return out;
      });
      assert.deepEqual(r, [true, true]);
    },
  },
  {
    name: 'difficulty: the title switches to hard, remembers it, and being flattened costs money',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = game.director;
        d.titleBoard();
        const key = (l) => d.board.keys.find((k) => k.choice?.label === l);
        const before = !!key('NORMAL');
        key('NORMAL').choice.act();
        const saved = JSON.parse(localStorage.getItem('1am.save')).hard;
        const after = !!key('HARD');
        const down = (hard) => {
          d.save.hard = hard;
          d.startNight(1);
          run(1);
          d.openShop('');
          d.stats.pay = 40;
          game.cast.monster('ghoul', { x: 3.5, z: -3 });
          d.playerDown();
          d.playerUp();
          return [d.stats.pay, d.state];
        };
        const normal = down(false);
        const hard = down(true);
        d.playerDown();
        d.playerUp();
        return { before, saved, after, normal, hard, second: d.state };
      });
      assert.deepEqual(r, { before: true, saved: true, after: true, normal: [40, 'shift'], hard: [30, 'shift'], second: 'summary' });
    },
  },
  {
    name: 'talking: speech bubbles never cover each other, the marker or a caption',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        run(5);
        // The same crowd every time.
        let seed = 5;
        Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        game.player.settings.guide = 'always';
        game.player.hurt = () => {};
        stand(0, 0.6, 0);
        const line = ['MINE!', 'YOU HAVE THE RIGHT TO REMAIN DELICIOUS, AND ALSO TO SCREAM.', 'WE WERE A PERSON!', 'I was told there would be a coupon for this. There was not.'];
        const crowd = ['ghoul', 'long', 'gremlin', 'ghoul'].map((id, i) => game.cast.monster(id, { x: -0.6 + i * 0.4, z: -1.4 - (i % 2) * 0.5 }));
        // Shuffled about below, and not to be knocked out by landing on each other.
        for (const c of crowd) (c.brain.think = () => {}), (c.hit = () => false);
        /** Where a flat panel lands on screen. `tall` is how much of it is filled, from the bottom. */
        const rect = (mesh, w, h, tall = 1, dy = 0) => {
          mesh.updateWorldMatrix(true, false);
          return [[-1, 0], [1, 0], [1, tall], [-1, tall]].map(([x, y]) => mesh.localToWorld(new THREE.Vector3((x * w) / 2, h * (y - 0.5) + dy, 0)).project(game.camera));
        };
        /** How deep two such shapes cut into each other: the least of it along any of their edges. */
        const cut = (p, q) => {
          if ([...p, ...q].some((v) => v.z > 1)) return 0;
          let least = Infinity;
          for (const s of [p, q])
            for (let i = 0; i < 4; i++) {
              const e = s[(i + 1) % 4].clone().sub(s[i]);
              const n = [-e.y, e.x].map((v) => v / Math.hypot(e.x, e.y));
              const span = (r) => r.map((v) => v.x * n[0] + v.y * n[1]);
              const [a, b] = [span(p), span(q)];
              least = Math.min(least, Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)));
            }
          return least;
        };
        const clash = [];
        let seen = 0;
        let shown = 0;
        let marker = 0;
        for (let i = 0; i < 16; i++) {
          // Everyone talks at once, from somewhere new, while the player looks about.
          crowd.forEach((c, k) => {
            c.pos.set(Math.sin(i * 1.7 + k * 1.9) * 0.9, 0, -1.6 + Math.cos(i * 2.3 + k) * 0.7);
            c.say(line[(i + k) % 4], { secs: 3 });
          });
          if (i % 5 === 4) game.ui.announce('CAPTION', 'with something under it', 1.4);
          run(1.2, (t) => {
            game.player.input.yaw = Math.sin(i + t) * 0.35;
            game.player.input.pitch = -0.15 + Math.sin(i * 1.3 + t) * 0.25;
            if (t < 0.25) return false;
            game.camera.updateMatrixWorld(true);
            const R = game.ui.bubbles.filter((b) => b.panel.mesh.visible).map((b) => rect(b.panel.mesh, 0.98, 0.43, b.tall));
            shown += R.length;
            seen++;
            const G = game.director.guide;
            if (G.root.visible && G.panel.mesh.visible) marker++, R.push(rect(G.panel.mesh, G.wide, 0.1));
            if (game.ui.banner.mesh.visible) R.push(rect(game.ui.banner.mesh, 1.4, 0.36));
            for (let a = 0; a < R.length; a++)
              for (let b = 0; b < a; b++) {
                const k = cut(R[a], R[b]);
                if (k > 0.015) clash.push(`${i}/${t.toFixed(2)} ${a}-${b} of ${R.length}: ${k.toFixed(3)}`);
              }
            return false;
          });
        }
        return { seen, each: shown / seen, marker, clash: clash.length, first: clash.filter((_, i) => i % 80 === 0) };
      });
      assert(r.each > 2 && r.marker > 100, JSON.stringify(r));
      assert.equal(r.clash, 0, `${r.clash} of ${r.seen} frames: ${r.first}`);
      return `${r.each.toFixed(1)} bubbles up at a time over ${r.seen} frames`;
    },
  },
  {
    name: 'brawl: ghouls box, cover their faces and not their stomachs, and leave beginners alone',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const go = (brawl) => {
          const d = sandbox();
          stand(0, 0.2, 0);
          let hurts = 0;
          game.player.hurt = () => hurts++;
          const acts = [];
          const m = game.cast.monster('ghoul', { x: 0, z: -2 });
          m.brain.fight.s.skill = brawl;
          m.brain.fight.s.throws = 0;
          const play = m.play.bind(m);
          m.play = (a, k) => (acts.push(a), play(a, k));
          d.box.heat = 0;
          run(35);
          delete game.player.hurt;
          return { m, acts, hurts, fancy: acts.filter((a) => ['gut', 'backhand', 'lunge'].includes(a)).length };
        };
        const novice = go(0);
        const pro = go(1);
        // Punches on a raised guard, then under it, then one too big to stop.
        const { m } = pro;
        m.brain.think = () => {};
        const land = (part, power) => {
          m.hp = m.maxHp;
          m.stun = 0;
          run(1);
          m.play('guard');
          run(0.15);
          const was = m.hp;
          m.hit(part, 10, { x: 0, y: 0, z: -1 }, power, 'fist');
          return was - m.hp;
        };
        const guard = [land(1, 0.7), land(0, 0.7), land(1, 1.2)];
        // A fist on its way to the face gets a reaction, sooner or later.
        const f = m.brain.fight;
        let covers = 0;
        for (let i = 0; i < 40; i++) {
          m.act = 'none';
          f.coverT = 0;
          const h = game.player.hands[1];
          h.pos.copy(m.rig.pos[1]).add(new THREE.Vector3(0, 0, 0.5));
          h.vel.set(0, 0, -4);
          f.defend(0.01, 1);
          if (m.acting === 'guard' || m.acting === 'sway') covers++;
        }
        return { novice: [novice.fancy, novice.hurts], pro: [pro.fancy, pro.hurts], guard, covers };
      });
      assert.equal(r.novice[0], 0, 'no fancy moves on the first night');
      assert(r.pro[0] >= 3 && r.pro[1] >= 5, `pro ${r.pro}`);
      const [face, gut, big] = r.guard;
      assert(face > 0 && face < gut * 0.6 && big > gut, `guard ${r.guard}`);
      assert(r.covers > 12 && r.covers < 38, `covered ${r.covers} of 40`);
      return JSON.stringify(r);
    },
  },
  {
    name: 'looks: everyone in the pack stands up straight, faces bruise and stay bruised, and nobody blinks a skull',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = { odd: [], bruise: {} };
        const all = [...Object.values(PEOPLE_BY_ID).map((p) => p.look), ...['ghoul', 'ghost', 'long', 'bear', 'handbear', 'gremlin', 'boss', 'vincent', 'greg', 'susan', 'officer', 'tourist', 'deputy', 'raven', 'jade', 'omar', 'phil', 'nadia', 'wendy', 'earl', 'tess', 'gus', 'carol'].map((model) => ({ model }))];
        for (const look of all) {
          const d = sandbox();
          const b = d.visit(PEOPLE_BY_ID.tanner, 0, ['coffee']);
          const { c } = b;
          b.think = () => {};
          run(0.2);
          c.morph(look, {});
          run(1.2);
          const [torso, head, , handL, , handR, , footL, , footR] = c.rig.pos;
          const dims = c.rig.dims;
          const top = head.y + dims.head;
          const sole = Math.min(footL.y, footR.y) - dims.sh / 2;
          // Up on its feet, arms at its sides, left hand on the left.
          if (c.body !== 'up' || head.y < torso.y + 0.15 * dims.s || Math.abs(sole) > 0.12 || top > 2.9 || Math.max(handL.y, handR.y) > torso.y + 0.35 * dims.s) out.odd.push([look.model, c.body, sole, top, handL.y, torso.y]);
          c.poof(0);
        }
        const d = sandbox();
        const b = d.visit(PEOPLE_BY_ID.chad, 0, ['coffee']);
        for (const [k, c] of [['chad', b.c], ['ghoul', game.cast.monster('ghoul', { x: 1, z: -2 })]]) {
          const marks = [];
          for (const left of [1, 0.7, 0.4, 0.1]) {
            c.hp = c.maxHp * left;
            run(1 / 72);
            marks.push(c.rig.skin.shown.face.z);
          }
          c.hp = c.maxHp;
          run(0.1);
          c.rig.skin.face('calm', true, 0);
          out.bruise[k] = [marks.join(), c.battered, c.rig.skin.shown.face.y];
        }
        return out;
      });
      assert.deepEqual(r.odd, []);
      assert.deepEqual(r.bruise, { chad: ['0,1,2,3', 3, 1], ghoul: ['0,1,2,3', 3, 0] });
    },
  },
  {
    name: 'brawl: monsters take a hit, finish the swing, and wrench free',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const out = {};
        const F = { x: 0, y: 0, z: -1 };
        const fresh = (id) => {
          sandbox();
          stand(0, 2.72, 0);
          const m = game.cast.monster(id, { x: 0, z: -2 });
          run(1.2);
          m.brain.think = () => {};
          m.goTo(null);
          run(0.3);
          return m;
        };
        // A good punch in the middle of its swing does not call the swing off. On a person it does.
        const m = fresh('ghoul');
        m.play('hook');
        run(0.4);
        m.hit(0, 15, F, 0.8, 'fist');
        out.swings = m.acting;
        const chad = game.director.visit(PEOPLE_BY_ID.chad, 0, []).c;
        run(0.2);
        chad.brain.think = () => {};
        chad.play('hook');
        run(0.4);
        chad.hit(0, 15, F, 0.8, 'fist');
        out.person = chad.acting;
        // A bat to the head hurts and moves it, but does not floor it.
        const bat = fresh('ghoul');
        const at = bat.pos.clone();
        bat.hit(1, 24, F, 1.4, 'item');
        run(0.5);
        out.batted = [bat.body, bat.pos.distanceTo(at)];
        // One swing that rattles against it three times is one swing.
        const one = fresh('ghoul');
        const it = item('bat', 0, 1.2, -1.4);
        const h = game.player.hands[1];
        h.holdItem(it, true);
        const strike = () => {
          it.ent.pv.set(0, 0, -6);
          h.vel.set(0, 0, -6);
          onContact(it.ent, one.rig.ents[0]);
        };
        run(0.1);
        const hp = one.hp;
        it.pos.copy(one.rig.pos[0]).z += 0.3;
        strike();
        const first = hp - one.hp;
        run(0.15);
        it.pos.copy(one.rig.pos[0]).z += 0.3;
        strike();
        out.rattle = [first, hp - one.hp];
        h.let();
        // Held: it gets loose, unless it is nearly finished.
        const grab = (id, hurt) => {
          const c = fresh(id);
          c.hp *= hurt;
          const hand = game.player.hands[0];
          let free = false;
          c.brain.loose = () => (free = true);
          for (let t = 0; t < 4; t += 1 / 72) {
            // Nobody is squeezing a controller here, so take hold afresh every frame.
            c.grabbedBy(hand, 0);
            run(1 / 72);
            if (free) return t;
          }
          return 99;
        };
        out.held = [grab('ghoul', 1), grab('boss', 1), grab('ghoul', 0.2), grab('gremlin', 1)];
        out.bad = sane();
        return out;
      });
      assert.equal(r.swings, 'hook');
      assert.equal(r.person, 'none');
      assert.equal(r.batted[0], 'up');
      assert(r.batted[1] < 0.6, `sent ${r.batted[1]} m`);
      assert(r.rattle[0] > 8 && r.rattle[1] < r.rattle[0] * 1.1, `rattle ${r.rattle}`);
      const [ghoul, boss, weak, small] = r.held;
      assert(ghoul > 0.8 && ghoul < 2.2 && boss < ghoul && weak === 99 && small === 99, `held ${r.held}`);
      assert.equal(r.bad, '');
      return JSON.stringify(r);
    },
  },
  {
    name: 'walls: stand up to fists, bats and a gentle toss, not to a body thrown hard',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        const wall = game.store.walls.find((w) => w.kind === 'wall' && Math.abs(w.pos.z - 1.2) < 1.2 && w.pos.x > 4);
        const out = {};
        const h = game.player.hands[1];
        for (let i = 0; i < 25; i++) {
          h.vel.set(6, 0, 0);
          h.speed = 6;
          onContact(h.ent, wall.ent);
          run(0.3);
        }
        out.fists = wall.broken;
        const toss = (v) => {
          const c = game.cast.monster('ghoul', { x: 4, z: wall.pos.z });
          c.brain.think = () => {};
          run(0.3);
          const n = game.store.walls.filter((w) => w.broken).length;
          c.letGo(new THREE.Vector3(v, 0.5, 0));
          run(1.2);
          const broke = game.store.walls.filter((w) => w.broken).length - n;
          c.poof(0);
          game.cast.clear();
          return broke;
        };
        out.gentle = toss(3);
        out.hard = toss(9);
        return out;
      });
      assert.equal(r.fists, false);
      assert.equal(r.gentle, 0);
      assert(r.hard > 0, 'a hard throw still goes through');
    },
  },
  {
    name: 'brawl: every swing, on every body, reaches somebody who stands still for it',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const missed = [];
        const near = { ghoul: 1.08, long: 1.16, boss: 1.02, trench: 0.87, gremlin: 0.57, ghost: 0.93 };
        for (const [id, acts] of [['ghoul', ['jab', 'hook', 'gut', 'slam', 'backhand']], ['long', ['jab', 'hook', 'slam', 'gut']], ['boss', ['jab', 'hook', 'slam', 'gut']], ['trench', ['jab', 'hook', 'slam', 'gut', 'backhand']], ['gremlin', ['jab', 'slam']], ['ghost', ['jab', 'slam']]]) {
          sandbox();
          stand(0, -2, 0);
          game.player.hands.forEach((h) => (h.squeeze = 0));
          let hits = 0;
          game.player.hurt = () => hits++;
          for (const act of acts) {
            // Stood where it stops when it closes in on you, swinging only when told to.
            const m = game.cast.monster(id, { x: 0, z: -2 - near[id] });
            m.brain.think = () => m.brain.fight.striking();
            m.hit = () => false;
            m.knockDown = () => {};
            m.face = game.player.pos;
            run(1);
            let landed = 0;
            for (let i = 0; i < 3; i++) {
              hits = 0;
              m.play(act);
              run(1.6);
              landed += Math.min(1, hits);
            }
            if (landed < 3) missed.push(`${id} ${act} ${landed}/3 from ${Math.hypot(m.pos.x - game.player.pos.x, m.pos.z - game.player.pos.z).toFixed(2)} m, ${m.body}`);
            m.poof(0);
            run(0.2);
          }
        }
        // The two whose backhand would go over the top never try one.
        for (const id of ['long', 'boss']) {
          const m = game.cast.monster(id, { x: 0, z: -4 });
          for (let i = 0; i < 80; i++) if (m.brain.fight.plan(1).includes('backhand')) missed.push(`${id} would backhand`);
          m.poof(0);
        }
        return missed;
      });
      assert.deepEqual(r, []);
    },
  },
  {
    name: 'regress: money and slices lie on top of the scanner and the order mat, not inside them',
    run: async (page) => {
      const r = await page.evaluate(() => {
        sandbox();
        stand(0, 2.6, 0);
        const ray = new THREE.Raycaster();
        const hidden = [];
        let looked = 0;
        for (const id of ['cash', 'cheese', 'tomato', 'lettuce'])
          for (const [x, z] of [[0.42, 1.64], [0.36, 1.58], [0.5, 1.7], [0.42, 1.8], [-0.98, 1.63], [-1.12, 1.72], [-0.98, 1.44]]) {
            const it = item(id, x, 1.0, z);
            run(1.2);
            // three.js remembers where instances were the first time anything asked.
            game.scene.traverse((o) => o.isInstancedMesh && (o.boundingSphere = null));
            const w = it.def.shape.w ?? it.def.shape.r * 1.3;
            const d = it.def.shape.d ?? w;
            for (const a of [-0.35, 0, 0.35])
              for (const b of [-0.35, 0, 0.35]) {
                const p = new THREE.Vector3(a * w, 0, b * d).applyQuaternion(new THREE.Quaternion().copy(it.ent.body.rotation())).add(it.pos);
                // Straight down on it, as somebody leaning over the counter would look.
                ray.set(p.clone().setY(p.y + 0.12), new THREE.Vector3(0, -1, 0));
                ray.far = 0.2;
                const hit = ray.intersectObjects(game.scene.children, true).find((h) => h.object.visible && h.object.isMesh);
                looked++;
                if (!hit?.object.isInstancedMesh) hidden.push(`${id} at ${x},${z}`);
              }
            game.items.remove(it);
          }
        return { looked, hidden: hidden.length, where: [...new Set(hidden)] };
      });
      assert.equal(r.looked, 252);
      assert.deepEqual(r.where, []);
    },
  },
  {
    name: 'guide: keeps quiet unless you are stuck, points at what is behind you, and can be turned off',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = sandbox();
        const G = d.guide;
        const out = {};
        const m = game.cast.monster('ghoul', { x: 0, z: -1.5 });
        stand(0, 0.2, 0);
        run(0.4);
        out.front = G.root.visible;
        m.pos.set(0, 0, -1);
        stand(0, 0.2, Math.PI);
        run(0.3);
        // An arrow and no words.
        out.back = [G.step?.text, G.root.visible, G.panel.mesh.visible];
        // The marker sits inside the view even though its target does not.
        const v = G.root.position.clone().sub(game.player.head).normalize();
        out.inView = v.dot(game.player.forward) > 0.85;
        for (let n = 0; n < 60 && m.alive && !m.out; n++) punch(m, n % 2, 5), run(0.3);
        out.beaten = d.save.known.fight;

        const serve = () => {
          stand(0, 2.72, 0);
          const b = d.visit(PEOPLE_BY_ID.doug, 1, []);
          b.v.patienceMul = 50;
          run(60, () => d.current === b && b.asked === 2);
          run(0.4);
          return b;
        };
        d.save.known = {};
        serve();
        out.fresh = [G.step?.skill, G.root.visible];
        // Stuck: it speaks up for a moment, then leaves them to it.
        const first = run(25, () => G.root.visible);
        out.nudge = first > 8;
        out.words = G.panel.mesh.visible;
        out.leaves = run(12, () => !G.root.visible) > 3;
        // Slower to speak once they have done it before.
        d.save.known = { scan: 1, bell: 1 };
        G.stale = 0;
        out.later = run(40, () => G.root.visible) > first;
        game.player.settings.guide = 'always';
        run(0.4);
        out.always = G.root.visible;
        game.player.settings.guide = 'off';
        run(0.4);
        out.off = G.root.visible;
        return out;
      });
      assert.deepEqual(r, { front: false, back: ['BEHIND YOU', true, false], inView: true, beaten: 1, fresh: ['scan', false], nudge: true, words: true, leaves: true, later: true, always: true, off: false });
    },
  },
  ...['burger', 'cheeseburger', 'works', 'hotdog', 'dogsauce', 'fries', 'coffee', 'cola', 'slush'].map((recipe) => ({
    name: `guide: obeying the marker and nothing else makes ${recipe}`,
    run: async (page) => {
      const r = await page.evaluate((recipe) => {
        const d = sandbox();
        const p = game.player;
        // Drive the hands the way controllers would, without needing a headset session.
        p.input.xr = true;
        p.input.read = () => {};
        p.input.headP.set(0, 1.65, 0);
        const [L, R] = p.input.hands;
        for (const h of [L, R]) (h.tracked = true), h.p.set(0.3, 1.2, 0), h.q.identity();
        const b = d.visit(PEOPLE_BY_ID.doug, 1, [recipe]);
        b.v.patienceMul = 50;
        run(60, () => d.current === b && b.asked === 2);
        let verdict = null;
        const ring = b.ring.bind(b);
        b.ring = () => (verdict = ring() ?? verdict);
        const V = (o) => new THREE.Vector3(o.x, o.y, o.z);
        const hand = p.hands[1];
        /** Walk within reach, then move the hand there at a human pace. */
        const go = (to, speed = 1.8) => {
          p.rig.position.set(Math.max(-1.75, Math.min(1.75, to.x)), 0, Math.max(2.2, Math.min(3.15, to.z)));
          p.rig.updateMatrixWorld(true);
          for (let i = 0; i < 400; i++) {
            const l = p.rig.worldToLocal(V(to)).sub(R.p);
            const n = l.length();
            if (n < 0.004) break;
            R.p.add(l.multiplyScalar(Math.min(1, speed / 72 / n)));
            run(1 / 72);
          }
        };
        const squeeze = (on) => {
          R.gripDown = on && !R.grip;
          R.grip = on;
          run(1 / 72);
          R.gripDown = false;
        };
        const log = [];
        let same = 0;
        for (let i = 0; i < 90 && !verdict; i++) {
          run(0.3);
          const s = d.guide.step;
          if (!s) continue;
          if (log.at(-1) !== s.text) log.push(s.text), (same = 0);
          else if (++same > 25) break;
          const t = s.text;
          const at = V(s.at);
          if (/^(GRAB|PICK|TAKE)/.test(t)) {
            squeeze(false);
            go(at.clone().add(V({ x: 0, y: 0.25, z: 0 })));
            go(at.clone().add(V({ x: 0, y: 0.02, z: 0.04 })));
            squeeze(true);
            go(at.clone().add(V({ x: 0, y: 0.3, z: 0 })));
          } else if (/^(PUT|STACK|DROP|MONEY)/.test(t)) {
            const it = hand.grip.item;
            // Centre what is in the hand over the spot, lower it, let go.
            const aim = (y) => go(at.clone().add(V({ x: 0, y, z: 0 })).add(p.input.hands[1].p.clone().applyMatrix4(p.rig.matrixWorld)).sub(it.pos));
            aim(0.25);
            aim(0.25);
            aim(t.startsWith('DROP') ? 0.12 : 0.075);
            run(0.2);
            squeeze(false);
            run(0.3);
            go(at.clone().add(V({ x: 0, y: 0.35, z: 0 })));
          } else if (/^SWIPE/.test(t)) {
            go(at.clone().add(V({ x: -0.3, y: 0.1, z: 0 })));
            go(at.clone().add(V({ x: 0, y: 0.06, z: 0 })));
            go(at.clone().add(V({ x: -0.35, y: 0.06, z: 0 })));
            squeeze(false);
          } else if (/^HOLD IT UNDER/.test(t)) {
            const it = hand.grip.item;
            // The machine faces the player: in from the front, back out the same way.
            go(at.clone().add(V({ x: 0, y: 0, z: -0.3 })).add(hand.pos).sub(it.pos));
            go(at.clone().add(hand.pos).sub(it.pos));
            go(at.clone().add(V({ x: 0, y: -0.02, z: 0 })).add(hand.pos).sub(it.pos));
            squeeze(false);
            go(at.clone().add(V({ x: 0, y: 0, z: -0.35 })));
          } else if (/^(PRESS|HIT THE BELL)/.test(t)) {
            const side = t.startsWith('PRESS') ? V({ x: 0, y: 0, z: -0.2 }) : V({ x: 0, y: 0.25, z: 0 });
            go(at.clone().add(side));
            go(at, 1);
            go(at.clone().add(side));
          } else if (/^PULL/.test(t)) {
            squeeze(false);
            go(at.clone().add(V({ x: 0, y: 0, z: -0.2 })));
            go(at);
            squeeze(true);
            for (let a = 0.2; a < 1.4; a += 0.2) go(at.clone().add(V({ x: 0, y: -0.36 * (1 - Math.cos(a)), z: -0.36 * Math.sin(a) })));
            squeeze(false);
            run(2);
          } else if (/^TIP/.test(t)) {
            // Upside down over the food, nozzle first.
            go(at.clone().add(V({ x: 0, y: 0.4, z: 0 })));
            R.q.setFromAxisAngle(V({ x: 1, y: 0, z: 0 }), Math.PI + Math.PI / 6);
            run(0.3);
            go(at.clone().add(V({ x: 0, y: 0.35, z: 0 })).add(V({ x: hand.pos.x - hand.grip.item.pos.x, y: 0, z: hand.pos.z - hand.grip.item.pos.z })));
            R.trig = true;
            run(0.8);
            R.trig = false;
            R.q.identity();
            go(at.clone().add(V({ x: 0.4, y: 0.3, z: 0 })));
            squeeze(false);
          } else run(0.7);
        }
        return { score: verdict?.score ?? null, remarks: verdict?.remarks, log };
      }, recipe);
      assert(r.score >= 90, `${r.score} ${r.remarks}: ${r.log.join(' > ')}`);
      return `${r.score}: ${r.log.length} steps`;
    },
  })),
  {
    name: 'sandbox soak: ignore everyone, then seven busy minutes',
    run: async (page) => {
      const r = await page.evaluate(() => {
        const d = game.director;
        d.startSandbox();
        const seen = new Set();
        let peak = 0;
        const watch = () => {
          for (const c of game.cast.active) seen.add(c);
          peak = Math.max(peak, game.physics.world.bodies.len());
          return false;
        };
        // Ignored customers have to give up by themselves, each when their own patience says so: up to 242 seconds for the
        // most patient one with a hot order, counted from when they ask. Impostors ahead of them can hold up the line before that.
        const limit = ({ brain: b }) => (b.who?.patience ?? 95) * (b.v.patienceMul ?? 1) * (1 + b.order.food.length * 0.4) + 5;
        const asked = new Map();
        let waited = -999;
        const gaveUp = run(600, (t) => {
          watch();
          for (const c of seen) {
            if (!c.human) continue;
            if (c.brain.asked === 2 && !asked.has(c)) asked.set(c, t);
            if (asked.has(c)) waited = Math.max(waited, t - asked.get(c) - limit(c));
            if (c.brain.phase === 'leave') return true;
          }
          return waited > 0;
        });
        const idle = seen.size;
        // Now do the job: ring people up, and see off anything that is not a person.
        let next = 0;
        run(420, (t) => {
          watch();
          if (t < next) return false;
          next = t + 4;
          if (d.current?.asked === 2) d.bell();
          const m = game.cast.monsters.find((c) => !c.out && !c.phased);
          if (m) m.hit(1, 30, { x: 0, y: 0.1, z: -1 }, 1, 'item');
          return false;
        });
        return { idle, gaveUp, waited, busy: seen.size - idle, served: d.stats.served, peak, bad: sane() };
      });
      assert(r.gaveUp > 0, 'nobody walked out');
      assert(r.waited <= 0, `somebody waited ${r.waited} seconds longer than they should have`);
      assert(r.busy >= 12, `only ${r.busy} visitors in seven busy minutes`);
      assert(r.served >= 8, `only served ${r.served}`);
      assert(r.peak < 700, `${r.peak} bodies`);
      assert.equal(r.bad, '');
      return `first walkout ${r.gaveUp.toFixed(0)}s, ${r.busy} busy visitors, served ${r.served}, peak ${r.peak} bodies`;
    },
  },
  {
    name: 'xr regress: release while paused, dropped controller, back into VR',
    xr: true,
    run: async (page) => {
      const enter = async () => {
        await page.click('#vr');
        await page.waitForFunction(() => window.game.renderer.xr.isPresenting && document.getElementById('landing').hidden, null, { timeout: 30000 });
      };
      await enter();
      const r = await page.evaluate(async () => {
        const g = window.game;
        const p = g.player;
        const frames = async (n) => {
          for (let i = 0; i < n; i++) await new Promise((ok) => g.renderer.xr.getSession().requestAnimationFrame(ok));
        };
        const right = device.controllers.right;
        device.position.set(0, 1.65, 0);
        await frames(12);
        g.director.startNight(0);
        await frames(5);
        const out = {};

        // Hold something, pause, let go during the pause, carry on.
        const it = g.items.spawn('bat', p.hands[1].pos.clone());
        right.updateButtonValue('squeeze', 1);
        await frames(4);
        p.hands[1].holdItem(it, true);
        out.held = !!p.hands[1].grip;
        g.director.toggleMenu();
        await frames(4);
        right.updateButtonValue('squeeze', 0);
        await frames(4);
        out.whilePaused = g.director.timeScale();
        g.director.toggleMenu();
        await frames(4);
        out.stillHeld = !!p.hands[1].grip;

        // One pull of the trigger is one press, however long it is held.
        let downs = 0;
        right.updateButtonValue('trigger', 1);
        for (let i = 0; i < 12; i++) {
          await frames(1);
          if (p.input.hands[1].trigDown) downs++;
        }
        out.trig = p.input.hands[1].trig;
        out.repeats = downs > 1;
        right.connected = false;
        await frames(4);
        out.afterDrop = p.input.hands[1].trig;
        right.connected = true;
        right.updateButtonValue('trigger', 0);
        await frames(4);

        p.rig.position.x += 1.2;
        await frames(4);
        window.stood = { x: p.pos.x, z: p.pos.z };
        await g.renderer.xr.getSession().end();
        return out;
      });
      assert.deepEqual(r, { held: true, whilePaused: 0, stillHeld: false, trig: true, repeats: false, afterDrop: false });
      assert.equal(await page.isVisible('#landing'), true);
      // The headset comes back a metre away from where it left.
      await page.evaluate(() => device.position.set(0.9, 1.65, 0.4));
      await enter();
      const moved = await page.evaluate(async () => {
        const g = window.game;
        for (let i = 0; i < 20; i++) await new Promise((ok) => g.renderer.xr.getSession().requestAnimationFrame(ok));
        return Math.hypot(g.player.pos.x - stood.x, g.player.pos.z - stood.z);
      });
      assert(moved < 0.1, `came back ${moved.toFixed(2)} m from where they stood`);
    },
  },
  {
    name: 'xr: menu, phone, punch, throw, vault, pause on an emulated Quest 3',
    xr: true,
    run: async (page) => {
      await page.click('#vr');
      await page.waitForFunction(() => window.game.renderer.xr.isPresenting && window.game.director.board.open, null, { timeout: 30000 });
      const r = await page.evaluate(async () => {
        const g = window.game;
        const log = {};
        const p = g.player;
        const session = g.renderer.xr.getSession();
        const frame = () => new Promise((ok) => session.requestAnimationFrame(ok));
        const frames = async (n) => {
          for (let i = 0; i < n; i++) await frame();
        };
        const until = async (f, max = 400) => {
          for (let i = 0; i < max; i++) {
            if (f()) return true;
            await frame();
          }
          return false;
        };
        const pad = [device.controllers.left, device.controllers.right];
        const button = (s, id, v) => pad[s].updateButtonValue(id, v);
        // The emulator places the aim pose; the game reads the grip pose. Measure the difference once per call.
        const offset = (s) => {
          const w = p.input.hands[s].p;
          return { x: pad[s].position.x - w.x, y: pad[s].position.y - w.y, z: pad[s].position.z - w.z };
        };
        const place = async (s, world) => {
          const put = () => {
            const o = offset(s);
            const l = p.rig.worldToLocal(world.clone());
            pad[s].position.set(l.x + o.x, l.y + o.y, l.z + o.z);
          };
          put();
          await frames(2);
        };
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        /** Move a hand in a straight line at `speed` metres per game second. */
        const sweep = async (s, from, to, speed, stop) => {
          await place(s, from);
          await frames(6);
          const len = from.distanceTo(to);
          const o = offset(s);
          for (let d = 0; d < len; ) {
            d = Math.min(len, d + speed * g.dt);
            const l = p.rig.worldToLocal(from.clone().lerp(to, d / len));
            pad[s].position.set(l.x + o.x, l.y + o.y, l.z + o.z);
            await frame();
            if (stop?.()) return true;
          }
          return !!stop?.();
        };

        device.position.set(0, 1.65, 0);
        await frames(5);
        log.tracked = p.input.hands.map((h) => h.tracked);

        // Punch the big orange button to clock in.
        g.director.title();
        await frames(3);
        const key = g.director.board.keys[0];
        const kp = key.pos.clone();
        const toward = kp.clone().sub(p.head).setY(0).normalize();
        await sweep(1, kp.clone().addScaledVector(toward, -0.25), kp.clone().addScaledVector(toward, 0.06), 2, () => g.director.state === 'call');
        log.clockedIn = g.director.state;

        // Pick up the phone.
        const phone = g.items.all.find((i) => i.def.id === 'phone');
        await place(0, phone.pos);
        await frames(4);
        button(0, 'squeeze', 1);
        await frames(4);
        log.phone = phone.held === p.hands[0];
        await until(() => g.director.callLine >= 0, 60);
        // Fingers follow the controller's own aim instead of being cocked back from the wrist.
        const aim = new THREE.Vector3(0, 0, -1).applyQuaternion(pad[1].quaternion).transformDirection(p.rig.matrixWorld);
        log.cocked = Math.round((new THREE.Vector3(0, 0, -1).applyQuaternion(p.hands[1].quat).angleTo(aim) * 180) / Math.PI);

        // Letting go only puts Dale on speaker. The bell cuts him off.
        button(0, 'squeeze', 0);
        await frames(20);
        log.speaker = g.director.state;
        g.director.bell();
        log.opened = await until(() => g.director.state === 'shift', 60);

        // Somebody to hit.
        g.director.gap = 1e9;
        const b = g.director.visit(PEOPLE_BY_ID.chad, 0, []);
        const c = b.c;
        c.pos.set(0, 0, 0.88);
        c.morph(c.rig.look, {});
        await frames(20);
        const hp = c.hp;
        const head = c.rig.pos[1].clone();
        const at = p.head.clone().lerp(head, 0.3).setY(head.y);
        button(1, 'squeeze', 1);
        button(1, 'trigger', 1);
        log.punched = await sweep(1, at, head.clone().addScaledVector(head.clone().sub(at).normalize(), 0.15), 5, () => c.hp < hp);
        button(1, 'squeeze', 0);
        button(1, 'trigger', 0);
        await frames(30);

        // Pick them up and throw them at the door.
        const chest = c.rig.pos[0].clone();
        await place(1, chest);
        await frames(3);
        const chest2 = c.rig.pos[0].clone();
        await place(1, chest2);
        button(1, 'squeeze', 1);
        await frames(3);
        log.grabbed = p.hands[1].grip?.t;
        await sweep(1, p.hands[1].target.clone(), V(chest2.x, chest2.y + 0.4, chest2.z - 0.6), 4);
        button(1, 'squeeze', 0);
        await until(() => c.thrownAt > 0, 10);
        log.thrown = c.thrownAt > 0;
        await frames(40);
        log.flew = +(chest2.z - c.rig.pos[0].z).toFixed(2);
        g.cast.clear();

        // Grab the counter and pull it towards us.
        const edge = V(0.1, 0.93, 1.85);
        await place(1, edge);
        await frames(3);
        button(1, 'squeeze', 1);
        await frames(3);
        log.climb = p.hands[1].grip?.t;
        await sweep(1, p.hands[1].target.clone(), V(0.1, 0.55, 2.4), 1.6, () => p.vaulting);
        await until(() => !p.vaulting, 200);
        button(1, 'squeeze', 0);
        await frames(20);
        log.over = +p.pos.z.toFixed(2);
        log.height = +p.rig.position.y.toFixed(2);

        // Walk and turn.
        const z = p.pos.z;
        pad[0].updateAxes('thumbstick', 0, -1);
        await frames(25);
        pad[0].updateAxes('thumbstick', 0, 0);
        log.walked = +(z - p.pos.z).toFixed(2);
        const yaw = p.rig.rotation.y;
        pad[1].updateAxes('thumbstick', 1, 0);
        await frames(20);
        pad[1].updateAxes('thumbstick', 0, 0);
        await frames(3);
        log.turned = +(p.rig.rotation.y - yaw).toFixed(3);

        // Pause and resume.
        button(0, 'y-button', 1);
        await frames(3);
        button(0, 'y-button', 0);
        const t = g.director.timeScale();
        await frames(3);
        log.paused = t;
        const back = g.director.board.keys[0].pos.clone();
        const fw = back.clone().sub(p.head).setY(0).normalize();
        await sweep(1, back.clone().addScaledVector(fw, -0.25), back.clone().addScaledVector(fw, 0.06), 2, () => g.director.timeScale() === 1);
        log.resumed = g.director.timeScale();
        return log;
      });
      await shot(page, 'xr');
      await page.evaluate(() => window.game.renderer.xr.getSession().end());
      await page.waitForFunction(() => !document.getElementById('landing').hidden);
      assert.deepEqual(r.tracked, [true, true]);
      assert.equal(r.clockedIn, 'call');
      assert(r.phone, 'phone in hand');
      assert(r.cocked < 25, `fingers ${r.cocked} degrees off the controller's aim`);
      assert.equal(r.speaker, 'call');
      assert(r.opened, 'hanging up opens the shop');
      assert(r.punched, 'controller swing hurt them');
      assert.equal(r.grabbed, 'char');
      assert(r.thrown && r.flew > 0.8, `thrown ${r.flew} m`);
      assert.equal(r.climb, 'climb');
      assert(r.over < 1.3, `vaulted to z ${r.over}`);
      assert.equal(r.height, 0, 'feet back on the floor');
      assert(r.walked > 0.3, `walked ${r.walked}`);
      assert(Math.abs(Math.abs(r.turned) - Math.PI / 4) < 0.01, `turned ${r.turned}`);
      assert.equal(r.paused, 0);
      assert.equal(r.resumed, 1);
      return JSON.stringify(r);
    },
  },
];
