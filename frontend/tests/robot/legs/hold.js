// hold.js: "Hold the night" (src/vigil/), alone or beside others (tests/robot/together.mjs): trees are felled and carried to the fire by day, what fell from the sky is
// fetched, the great beast is met, and by night whoever plays stands by the fire. It goes on until so many nights were fought, and tells how each went.
import { byId } from '../page/hands.js';
import { HEARTH_BRAZIER } from '../../../src/world/homeAnchor.js';
import { lightOf, ringOf } from '../../../src/game/vigil.ts';
import { STUMP } from '../../../src/world/treeCut.ts';
import { TREE_KIND, TREE_STRIDE } from '../../../src/world/treeKinds.ts';

const HOME = { x: HEARTH_BRAZIER.x + 1.5, z: HEARTH_BRAZIER.z + 4.2 };

export const hold = {
  name: 'hold the night', limit: 2400, does: 'nights are held round one fire: it is fed, the dark goes back, and whoever is struck down comes back',
  async play(p, { S, eyes, body, far, foes, openPanel }) {
    const { nights = 3, who = 0 } = window.__robotHold ?? {};
    if (byId('title-screen')) {
      await p.tap(byId('title-continue') ? 'title-continue' : 'title-start');
      await p.until(() => !byId('title-screen'), 6, 'the title to leave');
    }
    await p.play();
    await p.until(() => S().gameStarted && body(), 20, 'the game to begin');
    if (!S().vigil) p.fail('this is no world where the night is held');
    await p.until(() => byId('vigil-held'), 20, 'the number of nights on the screen');
    const v = () => S().vigil, mine = () => eyes().hand();
    const out = { nights: [], gave: 0, threw: 0, felled: 0, stars: 0, beasts: 0 };
    let fought = 0, wasDay = S().isDay, low = 1, falls = p.tally.falls, step0 = v().step, none = 0;
    const passed = () => {
      low = Math.min(low, S().hearthFlame ?? 1);
      if (S().isDay === wasDay) return false;
      wasDay = S().isDay;
      if (!wasDay) { low = 1; p.log(`night ${S().nightCount} comes: step ${v().step}, ${v().loads.length} things lie about`); return true; }
      fought += 1;
      const n = { night: S().nightCount, held: v().held, best: v().best, step: v().step, low: +low.toFixed(2), falls: p.tally.falls - falls, level: S().level, health: `${Math.round(S().playerHealth)}/${S().maxHealth}`, grew: v().step - step0 };
      falls = p.tally.falls; step0 = v().step;
      out.nights.push(n); p.log(`dawn: ${JSON.stringify(n)}`);
      return true;
    };
    /** To the fire with what is in hand: thrown from some way off one time in three, and given by walking up to it. */
    const bring = async () => {
      const kind = mine()?.kind, before = v();
      if (rng() < 0.34) {
        await p.walk(HEARTH_BRAZIER, { within: 9, limit: 60, fight: false, what: 'the fire, to throw' });
        await p.face({ ...HEARTH_BRAZIER, y: body().feet + 1.6 });
        if (mine()) { p.hands.primary(true); await p.step(2); p.hands.primary(false); out.threw += 1; await p.seconds(1.6); }
      }
      if (mine()) await p.walk(() => (mine() ? HEARTH_BRAZIER : body()), { within: 2.2, limit: 60, fight: false, what: 'the fire' });
      await p.seconds(0.6);
      if (mine()) p.fail(`stood by the fire with a ${kind} and it was not taken`);
      if (v().fed !== before.fed || v().step !== before.step) out.gave += 1;
      await p.picture(`gave-${out.gave}`);
    };
    const take = async (load) => {
      await p.walk(() => { const o = v().loads.find((l) => l.id === load.id); return o && o.by === null ? o : body(); }, { within: 1.4, limit: 90, what: `the ${load.kind}` });
      const there = v().loads.find((l) => l.id === load.id);
      if (!there || there.by !== null) return;
      // By a finger there is only the prompt, and somebody else may have been quicker.
      for (let i = 0; i < 20 && !byId('act-prompt'); i++) await p.step();
      if (!byId('act-prompt') || v().loads.find((l) => l.id === load.id)?.by !== null) return;
      await p.talk();
      for (let i = 0; i < 30 && !mine(); i++) await p.step();
      if (!mine()) { none += 1; p.log(`pressed for the ${load.kind} and it stayed where it was`); if (none > 4) p.fail(`the ${load.kind} could not be taken, five times`); } else { none = 0; if (load.kind === 'star') out.stars += 1; }
    };
    const fell = async () => {
      const b = body(), R = Math.min(lightOf(v().step, S().hearthFlame, S().isDay), 200) - 4, all = [];
      for (const trees of eyes().trees.values()) for (let i = 0; i < trees.length; i += TREE_STRIDE) {
        const kind = trees[i + 3], at = { x: trees[i], y: trees[i + 1], z: trees[i + 2] };
        if (kind < STUMP && kind !== TREE_KIND.sapling && kind !== TREE_KIND.great && far(at, HEARTH_BRAZIER) < R && !bad.has(`${at.x} ${at.z}`)) all.push({ at, d: far(at, b) + far(at, HEARTH_BRAZIER) });
      }
      all.sort((a, c) => a.d - c.d);
      const t = all[Math.min(all.length - 1, who)]?.at;
      if (!t) { p.log(`no tree inside ${R} m`); await p.seconds(3); return; }
      const next = v().next;
      try { await p.walk(t, { within: 1.9, limit: 60, what: 'a tree' }); } catch (e) { bad.add(`${t.x} ${t.z}`); p.log(e.message.slice(0, 140)); p.still(); return; }
      for (let i = 0; i < 14 && v().next === next && S().isAlive && foes(9).length === 0; i++) await p.hit({ x: t.x, y: t.y + 1, z: t.z });
      await p.seconds(0.4);
      if (v().next === next) bad.add(`${t.x} ${t.z}`); else out.felled += 1;
    };
    const bad = new Set();
    let s = (who + 1) * 7919;
    const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    while (fought < nights) {
      if (passed()) { await p.picture(`${S().isDay ? 'dawn' : 'dusk'}-${S().nightCount}`); continue; }
      if (!S().isAlive) { await p.rise(); continue; }
      if (openPanel().length) { await p.close(); continue; } // the press for a log that somebody else had is the trader's
      const night = !S().isDay, b = body();
      if (mine()) { await bring(); continue; }
      if (night && far(b, HEARTH_BRAZIER) > 26) { await p.walk(HOME, { within: 5, limit: 90, reach: 5, what: 'the fire, at dusk' }); continue; }
      // The fire burns down by night: one goes for wood when it is low, and everybody when it is at its last.
      if (night && S().siege && S().hearthFlame > 0 && S().hearthFlame <= (who === 0 ? 0.5 : 0.25) && !foes(7).length) {
        const log = v().loads.filter((o) => o.by === null && far(o, HEARTH_BRAZIER) < 40).sort((a, c) => far(a, b) - far(c, b))[0];
        out.night = (out.night ?? 0) + 1;
        if (log) await take(log); else await fell();
        continue;
      }
      if (night && (foes(30).length || S().siege)) { await p.fight({ home: HOME, m: 24, limit: 12, done: () => passed() || !!mine() }); continue; }
      const R = ringOf(v().step), free = v().loads.filter((o) => o.by === null && (night ? far(o, HEARTH_BRAZIER) < 20 : o.kind === 'star' || far(o, HEARTH_BRAZIER) < R + 2)).sort((a, c) => far(a, b) - far(c, b));
      if (free.length > (who && free.length > 1 ? 1 : 0)) { await take(free[Math.min(who, free.length - 1)]); continue; }
      if (night) { await p.fight({ home: HOME, m: 24, limit: 5, done: passed }); continue; }
      const beast = [...eyes().mobs.entities].find((e) => e.missionVigil && e.health > 0);
      if (beast && who === 0 && S().playerHealth > S().maxHealth * 0.6) {
        await p.walk(() => beast.position, { within: 6, limit: 60, what: 'the great beast' }).catch((e) => p.log(e.message.slice(0, 140)));
        await p.fight({ m: 18, limit: 40, done: () => S().playerHealth < S().maxHealth * 0.25 || !S().isDay });
        if (!(beast.health > 0)) out.beasts += 1;
        continue;
      }
      await fell();
    }
    return { ...out, held: v().held, best: v().best, step: v().step };
  },
};
