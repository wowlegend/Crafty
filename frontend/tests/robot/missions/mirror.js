import { missionLeg } from './_site.js';
import * as plan from '../../../src/missions/mirror/plan.ts';

export const mirror = missionLeg('mirror', {
  does: 'the Mirror Shrine: the light is led door to door, the Gloam is torn out of its dark, the treasure opens',
  foot: { x: 0.5, z: 40, within: 5 },
  async play(p, s, { S }) {
    const glass = (k) => { const m = plan.MIRRORS[k].at; return s.at(m.x, m.h, m.z); };
    // A maul's blow lands late: it is waited for, or the next one turns the mirror past where it should stand.
    const turn = async (k, to, how) => { for (let i = 0; i < 8 && s.record().turns[k] !== to; i++) { const was = s.record().turns[k]; await how(glass(k)); for (let t = 0; t < 1.2 && s.record().turns[k] === was; t += 0.1) await p.seconds(0.1); } if (s.record().turns[k] !== to) p.fail(`mirror ${k} would not turn to ${to}: ${JSON.stringify(s.record().turns)}`); };
    await s.go(0.5, 17.5, { limit: 40 });
    await s.go(0.5, 12.5);
    await p.until(() => s.record().seen, 3, 'the shrine to be seen');
    await s.go(0.5, 10.6);
    const blows = [];
    for (let i = 0; i < 6 && !s.record().first; i++) { await p.hit(glass('a')); await p.seconds(1); const h = s.here(); blows.push(`stands ${s.record().turns.a} for whoever is at ${h.x.toFixed(1)}, ${h.z.toFixed(1)}`); }
    if (!s.record().first) p.fail(`six blows at the first mirror woke no door: it ${blows.join(', then ')}`);
    // The light goes on through the first door only while the first mirror sends it there.
    await turn('a', 1, p.hit);
    await s.go(-1, 8.2); await s.go(-1, 6); await s.go(0.5, 4.5); await s.go(0.5, -1.5);
    await turn('b', 3, p.hit);
    await s.go(-6, -1.6); await s.go(-6.6, -5.4);
    await turn('c', 3, p.shoot);
    await s.go(-7, -7.2); // nearer to it than to the one beside it
    await turn('d', 1, p.hit);
    await p.until(() => s.record().hand, 2, 'the second door to wake');
    await s.go(10, -7.5, { limit: 15 });
    await s.go(15, -7.2);
    await s.use(() => s.record().power, 'the hand mirror to be taken');
    await s.go(3, -7.4, { limit: 15 });
    const eye = plan.DOORS.court.eye;
    for (let i = 0; i < 40 && !s.record().court; i++) { p.aim(s.at(eye.x, eye.h, eye.z)); await p.step(2); }
    await p.until(() => s.record().court, 1, 'the court to open to the light thrown up');
    // The Gloam: stand in the shaft, look at it until its dark tears, then strike.
    await s.go(0.5, -8); await s.go(0.5, -13.5, { limit: 12 });
    const gloam = () => s.mobs().find((e) => e.keeper);
    await p.until(gloam, 8, 'the Gloam');
    for (let i = 0; i < 200 && !s.record().keeper; i++) {
      if (!S().isAlive) await p.rise();
      const g = gloam(), h = s.here();
      // It is made of the court's dark: lured out of it, it is gone until somebody comes back in.
      if (!g && (h.z > -11.5 || Math.abs(h.x) > 10.5)) { await s.go(0.5, -13.5, { limit: 60 }); continue; }
      if (!g) { await p.seconds(0.5); continue; }
      const spot = [plan.SHAFT.at.x, -4.5, 5.5][s.run().spotOf(g)];
      if (g.crusted) {
        await s.push(spot, -19.5, 4);
        for (let k = 0; k < 40 && gloam()?.crusted; k++) { p.aim({ x: g.position.x, y: g.position.y + 0.6, z: g.position.z }); await p.step(); }
      } else await p.fight({ m: 16, limit: 4, done: () => !gloam() || gloam().crusted });
    }
    await p.until(() => s.record().keeper, 1, `the Gloam to fall: ${gloam() ? `${Math.round(gloam().health)} of ${Math.round(gloam().maxHealth)} left` : 'it is not in its court'}`);
    await s.go(0.5, -26, { limit: 15 }); await s.go(0.5, -31.5, { limit: 12 });
    await s.use(() => s.record().done, 'the treasure to open');
    await s.go(3, -33.5); await s.go(1.2, -35.5); await s.go(0.5, -38.4, { limit: 10 });
    return { falls: p.tally.falls };
  },
});
