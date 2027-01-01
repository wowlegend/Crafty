// lanterns.js: the Lantern Road (src/missions/lanterns/), island by island. --query road=<day> walks the road of that day.
import { legsOf, roadOf, sanitize, SONG, songOf, songsOf } from '../../../src/missions/lanterns/rules.ts';
import { singerAt } from '../../../src/missions/lanterns/shape.ts';
import { S, body, eyes, mobs } from '../page/see.js';

const run = () => eyes().missions().lanterns, told = () => sanitize(S().missions?.lanterns);
/** The middle one of three is looked at and taken by the key. */
async function takes(t) { const o = run().offers()[1]; for (let k = 0; k < 7 && run().offers().includes(o); k++) { t.lookAt({ x: o.x, y: o.y + 1, z: o.z }); await t.seconds(0.3); await t.talk(); } }
const whole = (t) => t.set({ playerHealth: S().maxHealth });
const START = { night: 4, at: { x: 3.5, z: 24, yaw: 0 } };
const mine = () => mobs().filter((m) => m.mission === 'lanterns' && m.health > 0 && !m.dyingUntil);
/** Whatever the island asks, done by hand and blade. */
async function plays(t, player) {
  const trial = run().view()?.isle.trial, at = told().run?.at, over = () => told().run?.phase !== 'trial' || told().run?.at !== at;
  if (trial === 'crowd' || trial === 'duel' || trial === 'lord') { for (let i = 0; i < 12 && !over(); i++) { whole(t); await player.fight({ m: 34, limit: 12, home: body(), leash: 30, done: () => { whole(t); return over(); } }); await t.seconds(0.3); } }
  if (trial === 'light') { for (let i = 0; i < 400 && !over(); i++) { whole(t); const r = run().rings()[0]; if (r) { t.look(Math.atan2(-(r.x - body().x), -(r.z - body().z)), 0); t.hands.move(Math.hypot(r.x - body().x, r.z - body().z) > 1 ? { f: 1 } : undefined); } await t.seconds(0.12); } t.hands.move(); }
  if (trial === 'thief') { for (let i = 0; i < 300 && !over(); i++) { whole(t); const m = mine().find((e) => e.isStatic) ?? mine()[0]; if (m) { t.lookAt({ x: m.position.x, y: m.position.y, z: m.position.z }); const d = Math.hypot(m.position.x - body().x, m.position.z - body().z); t.hands.move({ f: d > 1.6 ? 1 : 0 }); if (d < 2.6) await t.strike(); } await t.seconds(0.1); } t.hands.move(); }
  // It looks at the star, and strikes as it is there.
  if (trial === 'volley') for (let i = 0; i < 900 && !over(); i++) {
    whole(t); const k = run().trial?.()?.king?.(), s = k?.star, near = s && !s.goes && s.grows === undefined && Math.hypot(s.x - body().x, s.z - body().z) < 3.9;
    if (k) t.lookAt(s && !s.goes ? { x: s.x, y: body().y, z: s.z } : { x: k.x, y: body().y, z: k.z });
    if (near) { await t.strike(); await t.picture?.(`volley-hit-${i}`); } else await t.seconds(0.06);
  }
  // By a bell it waits, and steps off and back again, till the storm has rung it; then on to the next.
  if (trial === 'bells') for (let i = 0; i < 900 && !over(); i++) {
    whole(t); const b = (run().trial?.()?.bells?.() ?? []).find((o) => !o.rung), d = b ? Math.hypot(b.x - body().x, b.z - body().z) : 0, off = i % 26 > 19;
    if (b) t.look(Math.atan2(-(b.x - body().x), -(b.z - body().z)) + (off ? Math.PI : 0), 0);
    t.hands.move(b && (off || d > 2.3) ? { f: 1 } : undefined); await t.seconds(0.1);
    if (i % 60 === 40) await t.picture?.(`bells-${i}`);
  }
  t.hands.move();
  // It looks at each stone as the song has them, and strikes it when the stones have done singing.
  if (trial === 'song') for (let i = 0; i < 60 && !over(); i++) {
    const v = run().view(), trialNow = run().trial?.(), says = trialNow?.view();
    if (!says?.n || says.line !== 'lanterns.song.answer') { await t.seconds(0.4); continue; }
    const legs = legsOf(run().record().run.day), notes = songOf(v.isle, Math.round(says.share * songsOf(legs).length), legs), p = singerAt(notes[notes.length - says.n], SONG.stones), s = trialNow.singers()[notes[notes.length - says.n]];
    t.lookAt({ x: s.x, y: s.y + 1, z: s.z }); trialNow.used({ x: p.x, h: 0, z: p.z + 1 }); await t.seconds(0.5);
  }
  return over();
}
export const lanterns = [
  {
    id: 'lanterns-up', proves: ['lanterns-post'], from: () => START, limit: 600,
    does: 'the lantern at the edge of the village carries the hero up to the first island',
    async play(player, _s, t) {
      const post = run().post();
      await t.put({ x: post.x - 1, z: post.z + 9 }); t.lookAt({ x: post.x, y: post.y + 6, z: post.z }); await t.seconds(1); await t.picture?.('a-post');
      const s = run().site(); t.lookAt({ x: s.x, y: s.floor - 14, z: s.z }); await t.seconds(0.6); await t.picture?.('b-sky');
      await t.put({ x: post.x, z: post.z + 2 }); t.lookAt({ x: post.x, y: post.y + 2, z: post.z }); await t.seconds(0.5); await t.talk();
      if (!t.ok(await t.soon(() => run().ride(), 3), 'nobody was carried')) return null;
      await t.seconds(1.4); await t.picture?.('c-ride'); await t.seconds(1.6); await t.picture?.('d-ride');
      if (!t.ok(await t.soon(() => !run().ride(), 8), 'the ride has no end')) return null;
      await t.seconds(0.6); await t.picture?.('e-landed');
      t.ok(t.hero().grounded, `they are not on their feet: ${JSON.stringify(body())}`);
      await t.seconds(2.5); await t.picture?.('f-trial');
      return null;
    },
  },
  {
    id: 'lanterns-pale', proves: ['lanterns-pale'], from: () => ({ ...START, at: { x: -5, z: 26, yaw: 0 }, coins: 30 }), limit: 400, reload: 'leaves title',
    does: 'the pale lantern flies the hero to a land under a law and home again, and the world at home is as it was',
    async play(_p, _s, t) {
      const pale = eyes().pale(), post = pale.post();
      await t.put({ x: post.x + 1, z: post.z + 6 }); t.lookAt({ x: post.x - 1, y: post.y + 2.4, z: post.z }); await t.seconds(1.5); await t.picture?.('pale-a-post');
      const first = pale.next();
      await t.put({ x: post.x, z: post.z + 2 }); t.lookAt({ x: post.x, y: post.y + 2, z: post.z }); await t.seconds(0.4);
      await t.strike(); await t.seconds(0.6);
      t.ok(pale.next() !== first, 'a blow did not turn it to another land');
      const law = pale.next(), coins = S().coins;
      await t.leaves({ law, coins, built: S().worldBlocks.size }, async () => { await t.talk(); await t.seconds(2.4); await t.picture?.('pale-b-ride'); await t.seconds(3); });
    },
    async after(player, _s, t, was) {
      await t.soon(() => eyes().pale(), 20); await t.picture?.('pale-c-comes');
      const pale = eyes().pale();
      t.ok(!t.byId('title-screen'), 'a title stands between them and the land');
      const films = player.tally.films;
      await player.play();
      t.is(pale.home(), true, 'whether they are in a land that they flew to');
      t.ok(body().y - pale.post().y > 18, `they came down from ${(body().y - pale.post().y).toFixed(0)} m only`);
      t.ok(await t.soon(() => S().missionShot || player.tally.films > films, 14), 'the land was not shown from high up');
      if (!t.ok(await t.soon(() => !pale.ride() && t.hero()?.grounded, 35), 'they never came down')) return null;
      await t.seconds(1); await t.picture?.('pale-f-landed');
      t.is(S().coins, was.coins + 150, 'coins for the first time in a land');
      t.is(S().playerHealth >= S().maxHealth * 0.99, true, 'whether they came down unhurt');
      const post = pale.post();
      await t.put({ x: post.x, z: post.z + 2 }); t.lookAt({ x: post.x, y: post.y + 2, z: post.z }); await t.seconds(0.6);
      await t.leaves({ ...was, coins: S().coins }, async () => { await t.talk(); await t.seconds(6); });
      return null;
    },
    async last(player, _s, t, was) {
      await t.soon(() => eyes().pale(), 20);
      t.ok(!t.byId('title-screen'), 'a title stands between them and home');
      await player.play(); await t.seconds(1);
      t.is([S().coins, S().worldBlocks.size, eyes().pale().home(), S().isAlive], [was.coins, was.built, false, true], 'their coins, what is built at home, whether they are away, and alive');
      await t.picture?.('pale-e-home');
    },
  },
  // One island each, the way there asked for and not played: what waits on it is.
  ...[['thief', 1], ['light', 1], ['volley', 1], ['bells', 1], ['song', 2], ['duel', 2], ['lord', 4]].map(([trial, to]) => ({
    id: `lanterns-${trial}`, proves: [`lanterns-${trial}`], from: () => START, limit: 900,
    does: `the ${trial} of the road can be done, and its lantern burns`,
    async play(player, _s, t) {
      const post = run().post(), { steps } = roadOf(run().day());
      await t.put({ x: post.x, z: post.z + 2 }); await t.seconds(0.4); await t.talk();
      const there = async (at) => t.ok(await t.soon(() => told().run?.at === at && !run().ride() && run().view(), 14), `never came to island ${at}: ${JSON.stringify([told(), run().ride(), body(), run().site(), run().part?.()])}`);
      if (!await there(0)) return null;
      for (let at = 0; at < to; at++) {
        run().ask('lit', at); await t.seconds(0.2); run().ask('open', at); await t.seconds(0.2);
        run().ask('go', Math.max(0, steps[at + 1].findIndex((o) => o.trial === trial)));
        const saw = []; for (let i = 0; i < 40 && !(told().run?.at === at + 1 && !run().ride() && run().view() && i > 3); i++) { await t.seconds(0.4); saw.push([Math.round(t.now()), told().run?.at, told().run?.phase, !!run().ride(), !!run().view(), S().missionCard?.id, S().missionShot, Math.round(S().hitstopUntil - performance.now()), Math.round(performance.now() - S().slowMoStart), Math.round(performance.now()), Math.round(body().x)].join(' ')); }
        if (!t.ok(told().run?.at === at + 1 && !run().ride(), saw.join('\n'))) return null;
      }
      await t.seconds(1.5); await t.picture?.(`${trial}-a`); await t.seconds(3); await t.picture?.(`${trial}-b`);
      if (!t.ok(await plays(t, player), `${run().view()?.isle.trial}: no end; ${mine().length} left, ${JSON.stringify(run().trial()?.view())}`)) { await t.picture?.(`${trial}-x`); return null; }
      await t.seconds(2); await t.picture?.(`${trial}-c`);
      return null;
    },
  })),
  {
    id: 'lanterns-laws', proves: ['lanterns-laws'], from: () => START, limit: 600,
    does: 'the laws of the day are told at the gate, and the first crowd can be beaten under them (--query road=<day> for others)',
    async play(player, _s, t) {
      const post = run().post();
      await t.put({ x: post.x, z: post.z + 2 }); t.lookAt({ x: post.x, y: post.y + 2, z: post.z });
      if (!t.ok(await t.soon(() => run().gate()?.laws.length, 4), 'nothing is told at the gate')) return null;
      await t.seconds(0.6); await t.picture?.('gate'); await t.talk();
      if (!t.ok(await t.soon(() => told().run && !run().ride() && run().view(), 14), 'never came up')) return null;
      const { laws } = run().view(), over = () => told().run?.phase !== 'trial'; let most = 0;
      await t.soon(() => mine().length > 1, 8); await t.picture?.('laws-a');
      for (let i = 0; i < 40 && !over(); i++) {
        whole(t); await player.fight({ m: 34, limit: 4, home: body(), leash: 30, done: () => { whole(t); most = Math.max(most, mine().length); return over(); } });
        if (i === 1 || i === 4) await t.picture?.(`laws-${i}`);
      }
      t.ok(over(), `${laws}: no end; ${mine().length} left`);
      t.say?.(`${laws}: at most ${most} at once, ${S().playerHealth} of ${S().maxHealth}, coins ${S().coins}`);
      return null;
    },
  },
  {
    id: 'lanterns-on', proves: ['lanterns-on'], from: () => START, limit: 900,
    does: 'past the lord his crate comes down before the hero and is broken open, then the relics rise, and a second lantern flies on to a stronger road',
    async play(player, _s, t) {
      const post = run().post(), { steps } = roadOf(run().day());
      await t.put({ x: post.x, z: post.z + 2 }); await t.seconds(0.4); await t.talk();
      const there = async (at) => t.ok(await t.soon(() => told().run?.at === at && !run().ride() && run().view(), 20), `never came to island ${at}: ${JSON.stringify(told())}`);
      if (!await there(0)) return null;
      for (let at = 0; at < steps.length - 1; at++) {
        run().ask('lit', at); await t.seconds(0.2); run().ask('open', at); await t.seconds(0.2); run().ask('go', 0);
        await t.soon(() => run().ride(), 3);
        if (!await there(at + 1)) return null;
      }
      run().ask('lit', steps.length - 1);
      const mineOf = () => [...eyes().loot.entities].find((c) => c.crate && c.of === undefined && Math.hypot(c.position.x - body().x, c.position.z - body().z) < 9);
      if (!t.ok(await t.soon(() => mineOf()?.landedAt !== undefined, 5), 'no crate came down near them')) return null;
      const c = mineOf(), b = body(), away = Math.hypot(c.position.x - b.x, c.position.z - b.z);
      t.ok(away > 1.4 && away < 7 && Math.abs(c.position.y - b.y) < 3, `it stands ${away.toFixed(1)} m off, ${(c.position.y - b.y).toFixed(1)} m up`);
      t.ok(!run().offers().length, 'the relics did not wait for it');
      await t.picture?.('on-crate');
      const opened = S().crates.opened;
      for (let i = 0; i < 26 && c.strike?.burstAt === undefined; i++) { const d = Math.hypot(c.position.x - body().x, c.position.z - body().z); t.lookAt({ x: c.position.x, y: c.position.y + 0.5, z: c.position.z }); if (d > 1.9) t.hands.move({ f: 1 }); else t.hands.move(); if (d < 2.4) await t.strike(); await t.seconds(0.35); }
      t.hands.move();
      if (!t.ok(S().crates.opened === opened + 1, `it was not broken open: ${JSON.stringify([c.strike?.n, body(), c.position])}`)) return null;
      if (!t.ok(await t.soon(() => run().offers().length || told().run?.phase === 'home', 9), 'nothing rose after it')) return null;
      await t.seconds(0.8); await t.picture?.('on-relics');
      if (run().offers().length) await takes(t);
      if (!t.ok(await t.soon(() => run().ways().some((w) => w.on), 8), `no lantern flies on: ${JSON.stringify(told())}`)) return null;
      await t.seconds(1.4); await t.picture?.('on-ways');
      const w = run().ways().find((o) => o.on); for (let k = 0; k < 40 && !run().ride(); k++) { t.lookAt({ x: w.x, y: w.y + 1.5, z: w.z }); t.hands.move({ f: 1, s: k % 12 > 8 ? 1 : 0 }); await t.seconds(0.3); }
      t.hands.move(); await t.seconds(3); await t.picture?.('on-ride');
      if (!await there(0)) return null;
      t.ok(Math.floor(told().run.day / 1e5) === 1, `it is no further road: ${told().run.day}`);
      await t.seconds(3); await t.picture?.('on-sixth');
      t.ok(await plays(t, player), `the sixth has no end; ${mine().length} left`);
      t.ok(await t.soon(() => told().best === 6, 4), `the best is ${told().best}`);
      return null;
    },
  },
  {
    id: 'lanterns-home', proves: ['lanterns-home'], from: () => START, limit: 900,
    does: 'past the lord one relic is chosen for good, and a lantern goes home with all of it',
    async play(player, _s, t) {
      const post = run().post(), { steps } = roadOf(run().day());
      await t.put({ x: post.x, z: post.z + 2 }); await t.seconds(0.4); await t.talk();
      const there = async (at) => t.ok(await t.soon(() => told().run?.at === at && !run().ride() && run().view(), 14), `never came to island ${at}: ${JSON.stringify(told())}`);
      if (!await there(0)) return null;
      for (let at = 0; at < steps.length - 1; at++) {
        run().ask('lit', at); await t.seconds(0.2); run().ask('open', at); await t.seconds(0.2); run().ask('go', 0);
        await t.soon(() => run().ride(), 3);
        if (!await there(at + 1)) return null;
      }
      const had = JSON.stringify([S().equipment?.relic, S().inventory?.blocks]);
      run().ask('lit', steps.length - 1);
      if (!t.ok(await t.soon(() => run().offers().length === 3 && run().keeps(), 16), 'no relics to choose from')) return null;
      await t.seconds(1); await t.picture?.('home-a-relics');
      await takes(t);
      t.ok(JSON.stringify([S().equipment?.relic, S().inventory?.blocks]) !== had, 'the relic is not theirs');
      if (!t.ok(await t.soon(() => run().ways()[0]?.home, 8), `no lantern home: ${JSON.stringify(told())}`)) return null;
      await t.seconds(1.4); await t.picture?.('home-b-card');
      const y0 = body().y, w = run().ways()[0]; for (let k = 0; k < 40 && !run().ride(); k++) { t.lookAt({ x: w.x, y: w.y + 1.5, z: w.z }); t.hands.move({ f: 1, s: k % 12 > 8 ? 1 : 0 }); await t.seconds(0.3); }
      t.hands.move();
      await t.seconds(2);
      t.ok(body().y > y0 + 1, `the lantern goes home down through the island: from ${y0.toFixed(1)} to ${body().y.toFixed(1)}`); await t.picture?.('home-c-ride');
      // With the bag open on the way, and over the land all of it.
      let least = Infinity; const over = () => { const b = body(), y = S().getMobFloor?.(b.x, b.z, b.y); if (Number.isFinite(y)) least = Math.min(least, b.feet - y); };
      await t.page('bag'); for (let k = 0; k < 6; k++) { await t.seconds(0.2); over(); } if (S().showInventory) await player.close(); if (S().showInventory) await t.press('Tab');
      t.ok(await t.soon(() => { over(); return !run().ride() && !told().run && Math.hypot(body().x - post.x, body().z - post.z) < 6 && t.hero().grounded; }, 24), `not home: ${JSON.stringify([told(), body()])}`);
      t.ok(least > -0.6, `it flew ${(-least).toFixed(1)} m through the land`);
      t.ok(told().best === steps.length, `the best is ${told().best}`);
      await t.picture?.('home-d-village');
      return null;
    },
  },
  {
    id: 'lanterns-others', proves: ['lanterns-others'], from: () => START, limit: 600,
    does: 'once all five have burned, the lantern at the gate goes up to five islands more, with laws of their own',
    async play(player, _s, t) {
      const post = run().post(), day = run().day(), had = S().missions?.lanterns;
      await t.put({ x: post.x, z: post.z + 2 });
      t.set({ missions: { ...S().missions, lanterns: { ...had, heard: true, seen: true, best: 5, day, lit: 5, run: null } }, roadPaid: { day, lit: 5, best: 171, most: 5 } });
      await t.seconds(1.2); t.look(0, 0.35); await t.seconds(0.6); await t.picture?.('others-a-gate');
      t.ok(run().isles().filter((o) => o.lit).length === 8, 'the five that burned are not in the sky');
      await t.talk();
      for (const [n, s] of [['b', 0.7], ['c', 0.9], ['d', 1.2]]) { await t.seconds(s); await t.picture?.(`others-${n}-sky`); }
      if (!t.ok(await t.soon(() => told().run?.at === 0 && !run().ride() && run().view(), 14), `never came up: ${JSON.stringify(told())}`)) return null;
      t.ok(told().run.day === day + 1e6, `it is no other road: ${told().run.day}`);
      await t.seconds(2.4); await t.picture?.('others-e-first');
      t.ok(await plays(t, player), `the first has no end; ${mine().length} left`);
      return null;
    },
  },
  {
    id: 'lanterns-whole', proves: ['lanterns-road'], from: () => START, limit: 1200,
    does: 'the whole road can be walked: five trials, a power after each, a lantern to the next, a lord, and home',
    async play(player, _s, t) {
      const post = run().post();
      await t.put({ x: post.x, z: post.z + 2 }); await t.seconds(0.4); await t.talk();
      for (let at = 0; at < 5; at++) {
        if (!t.ok(await t.soon(() => told().run?.at === at && !run().ride() && run().view(), 14), `never came to island ${at}: ${JSON.stringify(told())}`)) return null;
        await t.seconds(2); await t.picture?.(`w${at}a-${run().view().isle.trial}-${run().view().isle.land}`);
        if (!t.ok(await plays(t, player), `island ${at}, ${run().view()?.isle.trial}: its trial has no end; ${mine().length} left`)) { await t.picture?.(`w${at}x`); return null; }
        for (let g = 0; g < 3 && told().run?.phase === 'gift'; g++) {
          if (!await t.soon(() => run().offers().length || told().run?.phase !== 'gift', 6)) break;
          await t.seconds(1); if (at < 2 || at === 4) await t.picture?.(`w${at}b-powers`);
          if (!run().offers()[1]) break;
          await takes(t); await t.seconds(0.4);
        }
        if (!t.ok(await t.soon(() => run().ways().length, 8), `no way on from island ${at}: ${JSON.stringify(told().run)}`)) return null;
        const w = run().ways().at(-1); t.lookAt({ x: w.x, y: w.y + 1.5, z: w.z }); await t.seconds(1.6); await t.picture?.(`w${at}c-ways`);
        for (let k = 0; k < 40 && !run().ride(); k++) { t.lookAt({ x: w.x, y: w.y + 1.5, z: w.z }); t.hands.move({ f: 1, s: k % 12 > 8 ? 1 : 0 }); await t.seconds(0.3); }
        t.hands.move();
        if (!t.ok(run().ride(), `the lantern on island ${at} did not take them: ${JSON.stringify([w, body(), told().run])}`)) return null;
        await t.seconds(1.6); if (at === 1) await t.picture?.(`w${at}d-ride`);
      }
      t.ok(await t.soon(() => !run().ride(), 12), 'never home');
      return null;
    },
  },
];
