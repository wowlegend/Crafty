import { byId } from '../page/hands.js';
import { LAST, LEGS } from '../../../src/missions/pup/rules.ts';
import { stonesOf } from '../../../src/missions/pup/trail.ts';

// Its ground is a trail over the world and not a room, so it is walked in the world's own coordinates.
export const pup = {
  name: 'pup', does: 'the Lost Pup: the trail is followed through the storm, the pack falls, the pup is named, and its mother carries us home', limit: 420,
  async play(p, { S, body, far, mission }) {
    const run = () => mission('pup'), record = () => run().record();
    const site = await p.until(() => run()?.site?.(), 20, 'the Lost Pup to load');
    if (record().done) p.fail('this mission is already done in this save');
    const start = body(), pts = site.points;
    await p.walk({ x: site.x, z: site.z }, { within: 5.5, limit: 900, what: 'the den', reach: 8 });
    await p.until(() => record().seen, 5, 'the den to be seen');
    for (let n = 1; n < LAST; n++) {
      const a = pts[n - 1], b = pts[n], d = far(a, b);
      if (LEGS[n] === 'wind') {
        for (const st of stonesOf(a, b)) {
          await p.walk({ x: st.x - ((b.x - a.x) / d) * 1.9, z: st.z - ((b.z - a.z) / d) * 1.9 }, { within: 1.2, limit: 40, what: 'the lee of a stone' });
          await p.seconds(3.5);
        }
      }
      await p.walk(b, { within: 5, limit: 60, what: `point ${n} of the trail (${LEGS[n]})` });
      await p.until(() => record().way >= n, 3, `point ${n} of the trail to count`);
    }
    const log = pts[LAST], from = pts[LAST - 1], d = far(log, from);
    const short = (m) => ({ x: log.x - ((log.x - from.x) / d) * m, z: log.z - ((log.z - from.z) / d) * m });
    await p.walk(short(12), { within: 2, limit: 60, what: 'the hollow log' });
    await p.until(() => record().found, 4, 'the pup to be found');
    for (let i = 0; i < 6 && !record().pack; i++) {
      await p.fight({ m: 30, up: 12, limit: 60 });
      if (!S().isAlive) await p.rise();
      await p.walk(short(8), { within: 3, limit: 120, what: 'the hollow log' });
    }
    await p.until(() => record().pack, 3, 'the pack to be gone');
    await p.walk(short(2.6), { within: 1, limit: 30, what: 'the pup', fight: false });
    for (let i = 0; i < 6 && !record().pet; i++) { await p.talk(); await p.seconds(1.1); }
    await p.until(() => record().pet, 2, 'the pup to come to a hand');
    // Nobody is asked for a name with a monster at them.
    for (let i = 0; i < 3 && !S().showPupName; i++) { await p.fight({ m: 14, limit: 40 }); await p.until(() => S().showPupName, 6, 'the pup\'s name to be asked for').catch((e) => { if (i === 2) throw e; }); }
    const box = await p.until(() => byId('pup-name-field'), 4, 'somewhere to write the name');
    p.hands.tap(box, 'the name');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'Biscuit');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await p.step(3);
    p.hands.tap(byId('pup-name-keep'), 'the button that keeps the name');
    await p.seconds(0.5);
    if (S().pup?.name !== 'Biscuit') p.fail(`the pup's name was not kept: ${JSON.stringify(S().pup)}`);
    await p.close();
    // Its mother kneels: up on her back, and home.
    await p.until(() => run().mother.placed, 8, 'the pup\'s mother');
    await p.walk(() => run().mother, { within: 3.2, limit: 40, what: 'the pup\'s mother', fight: false });
    await p.talk();
    await p.until(() => run().goal() !== 'mission.pup.go.climb', 2, 'getting up on her back');
    const off = body(), t0 = p.now();
    await p.walk({ x: 0, z: 0 }, { within: 8, limit: 300, what: 'the Hearth, on her back', fight: false }).catch((e) => { if (!record().done) throw e; });
    await p.until(() => record().done, 4, 'the way home to be done');
    return { metres: Math.round(far(start, site)), rode: Math.round(far(off, body())), rodeFor: Math.round((p.now() - t0) / 1000) };
  },
};
