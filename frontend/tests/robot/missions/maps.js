// maps.js: the Pirate's Three Maps, as anyone would: the captain, his ship, the wreck opened with her gun, the skull's eyes, the
// ghost ship, the bottle, and the X on the last island, whose third spade wakes what sleeps under it. Where a place is still
// broken or the dragon alive, that sleeps on, and the third spade finds the pirates' own chest.
import { SEA_LEVEL } from '../../../src/world/oceanProfile.js';
import { makeSailor } from './_sea.js';
import { climbUp } from './giant.js';

const BLOWS = 5;

export const maps = {
  name: 'maps', limit: 900,
  does: 'the Pirate\'s Three Maps: the captain gives his ship, the wreck, the skull and the ghost ship each give up a piece, and the X is dug until the island moves',
  async play(p, see) {
    const { S, body, far, mission } = see;
    const run = () => mission('maps'), rec = () => run().record();
    await p.until(() => run()?.places?.(), 20, 'the maps mission to load');
    const w = run().places(), site = run().site(), out = site.cove.yaw, took = {};
    const off = (q, m) => ({ x: q.x + Math.sin(out) * m, z: q.z + Math.cos(out) * m });
    const sea = makeSailor(p, see, () => site.islands);
    const t0 = p.now(), lap = (what) => { took[what] = Math.round((p.now() - t0) / 1000); };
    const chart = async () => { await p.until(() => S().showSeaMap, 12, 'the sea map to open by itself'); await p.seconds(1); await p.close(); };
    const crew = () => see.mobs().filter((e) => e.mission === 'maps' && e.health > 0 && !e.dyingUntil);
    const put = async (id) => { const i = w.isle(id); await sea.sail(() => i.land, { within: 16, what: `the ${id}'s beach` }); await sea.ashore(i.land.shore, `the ${id}'s shore`); };
    const beat = async (at, what) => {
      // They may have come at whoever walked in, and be beaten already. One that strayed off bars nothing: the goal says who still does.
      const barred = () => crew().length > 0 && /crew|bones/.test(run().goal() ?? '');
      await p.until(() => crew().length || !/crew|bones/.test(run().goal() ?? ''), 6, what);
      for (let i = 0; i < 10 && barred(); i++) { if (!S().isAlive) await p.rise(); await p.walk(at, { within: 5, limit: 90, reach: 9 }); await p.fight({ m: 22, limit: 40 }); }
      if (barred()) p.fail(`${what} would not fall: ${crew().map((e) => `${e.type} ${far(e.position, body()).toFixed(0)} m`)}`);
    };
    const box = async (at, got, what) => { await p.walk(at, { within: 2.4, limit: 60, reach: 7, what }); await p.press(got, `a piece of the map from ${what}`); await chart(); };

    await p.walk(w.captain, { within: 3.2, limit: 1200, reach: 8, what: 'the pirate captain' });
    await p.talk();
    await p.until(() => rec().seen, 3, 'the captain to give his ship');
    await p.seconds(0.6);
    await p.fight({ m: 22, limit: 60, done: () => S().showSeaMap }); // by night they come to the cove as well, and a page stops nobody
    await p.turn('while the captain talks');
    await chart(); lap('captain');

    await p.walk(site.cove.dock.to, { within: 1.5, limit: 60, reach: 7, what: 'the end of the dock' }).catch(() => p.still());
    await sea.board();
    await p.turn('at the ship\'s wheel');
    await p.away('at the ship\'s wheel');
    await sea.sail(() => off(w.kegs, 52), { within: 16, what: 'the wreck\'s seaward side' });
    p.still();
    await p.picture('ship');
    took.kegBalls = await sea.fire(() => ({ ...w.kegs, y: w.kegs.y + 0.8 }), () => rec().wreck, { what: 'the powder' });
    await put('wreck');
    await p.walk(w.kegs, { within: 7, limit: 60, reach: 9, what: 'the open wreck' });
    await beat(w.wreck, 'the wreck\'s old crew');
    await box(w.wreckBox, () => rec().m1, 'the wreck\'s strongbox'); lap('wreck');

    await sea.board();
    await sea.sail(() => off(w.isle('skull'), 74), { within: 16, what: 'the skull\'s face' });
    p.still();
    took.eyeBalls = 0;
    for (const i of [0, 1]) took.eyeBalls += await sea.fire(() => ({ ...w.eyes[i], y: w.eyes[i].y + 1.7 }), () => rec().eyes & (1 << i), { what: `the skull's eye ${i + 1}` });
    await put('skull');
    const skull = w.isle('skull');
    for (const c of [skull.spots.path, ...w.climb]) await p.walk(c, { within: 1.8, limit: 60, reach: 6, what: 'the path up to the jaw' });
    await p.walk(w.gate, { within: 1.6, limit: 40, reach: 6, what: 'the skull\'s open mouth' });
    await p.walk(w.caveMiddle, { within: 6, limit: 30, reach: 9, what: 'the cave' });
    await beat(w.caveMiddle, 'the bones in the cave');
    await box(w.caveBox, () => rec().m2, 'the cave\'s strongbox'); lap('skull');
    for (const c of [w.gate, ...[...w.climb].reverse(), skull.spots.path, skull.land.shore]) await p.walk(c, { within: 1.8, limit: 60, reach: 6, what: 'the path down again' });

    // Round her at fifty metres, off the reef, never slowing, and a ball whenever one is ready.
    const reef = w.isle('reef');
    await sea.board();
    const c = Math.cos(site.yaw), n = Math.sin(site.yaw); // the sea lies turned another way in another land
    await sea.sail(() => ({ x: reef.x + 105 * c + 85 * n, z: reef.z - 105 * n + 85 * c }), { within: 30, what: 'the reef' });
    const g = run().ghost;
    let shot = 0, balls = 0;
    for (let t = 0; t < 420 && rec().ghost < BLOWS; t += 0.033) {
      if (balls === 2 && !took.shown) { took.shown = 1; await p.picture('ghost ship'); }
      if (!S().isAlive) { p.hands.rest(); await p.rise(); p.log(`sunk by the ghost ship at ${rec().ghost} blows`); await sea.board(); }
      if (!sea.steering()) await sea.board();
      const h = sea.hull(), dx = g.hull.x - h.x, dz = g.hull.z - h.z, d = Math.hypot(dx, dz) || 1, r = far(h, reef);
      const way = Math.sin(h.yaw) * dz - Math.cos(h.yaw) * dx >= 0 ? 1 : -1, lean = Math.max(-1, Math.min(1, (d - 50) / 25));
      sea.steer(r < 92 ? Math.atan2(-(h.x - reef.x), -(h.z - reef.z)) : Math.atan2((dz / d) * way - (dx / d) * lean, -(dx / d) * way - (dz / d) * lean));
      const err = sea.lay({ x: g.hull.x, y: g.hull.y + 1.6, z: g.hull.z });
      if (d < 110 && err < 0.06 && p.now() - shot > 1600) { shot = p.now(); balls += 1; p.hands.primary(true); await p.step(1); p.hands.primary(false); }
      await p.step();
    }
    p.hands.rest();
    if (rec().ghost < BLOWS) p.fail(`the ghost ship would not sink: ${rec().ghost} blows of ${balls} balls`);
    took.ghostBalls = balls; lap('ghost ship');
    await p.seconds(4);
    await sea.sail(() => run().bottleAt(), { within: 9, done: () => rec().m3, what: 'the bottle' });
    await p.until(() => rec().m3, 4, 'the bottle to be scooped up');
    await chart(); lap('bottle');

    const last = w.isle('sleeper');
    await put('sleeper');
    await p.walk(last.spots.beach, { within: 3, limit: 40, reach: 6, what: 'the last island\'s beach' });
    await p.until(() => rec().island, 4, 'the island to be known');
    await climbUp(p, see, () => far(body(), w.x) < 2.6 && body().feet > SEA_LEVEL + 12, 'the X on the hill\'s crown', { goal: w.x });
    for (let k = 1; k <= 3; k++) { await p.talk(); await p.until(() => rec().digs >= k || rec().done, 3, `spade ${k} of sand`); await p.seconds(1.1); }
    if (/chest$/.test(run().goal() ?? '')) { await p.seconds(1); await p.talk(); }
    await p.until(() => rec().done, 3, 'the last spade, or the chest it found, to end this story'); lap('the X');
    return { ...took, level: S().level };
  },
};
