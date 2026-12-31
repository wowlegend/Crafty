import { missionLeg } from './_site.js';
import * as plan from '../../../src/missions/bell/plan.ts';

export const bell = missionLeg('bell', {
  does: 'the Sunken Bell: the stair is dug out, the tides are called, the Warden falls, the treasure opens',
  foot: { x: 0.5, z: 7, h: 24, within: 3 },
  async play(p, s, see) {
    const { S } = see;
    const ring = (name) => { const b = plan.BELLS[name].at; return s.at(b.x, b.h, b.z); };
    // The stair under the bowl.
    await s.go(0.5, 4.2, { within: 1 });
    let picks = 0;
    const digs = async (x, h, z) => { for (let k = 0; k < 5 && await p.dig(s.at(x, h, z)); k++) picks += 1; };
    for (let z = 2.5; z > -10; z -= 1) {
      const step = 21 - (2.5 - z);
      await digs(0.5, step + 0.2, z); await digs(-0.5, step + 1.2, z); await digs(0.5, step + 1.6, z - 1);
      await s.push(0.5, z + 1.2, 1.5);
    }
    await s.go(0.5, -13.5, { h: 10, limit: 15, within: 0.9 });
    await p.until(() => s.record().seen, 3, 'the hall to be seen');
    // Down to the floor and its guard, by two bells. A blow that goes past the guard can ring the third, and the hall is full again: then once more.
    const dry = () => s.record().tide === 0;
    for (let i = 0; ; i++) {
      if (i) await s.go(0.5, -13.5, { h: 10, limit: 20, within: 0.9 });
      await s.go(2.5, -13.6, { h: 10 });
      await p.hit(ring('mid'));
      await p.until(() => s.record().tide === 1, 3, 'the first bell to take the water down');
      await p.seconds(3);
      if (!i) await p.away('in the Sunken Bell');
      // The west ledge, and the low bell through its bars.
      await s.go(-4, -20, { within: 1 });
      await s.go(-7.6, -20.5, { h: 5, limit: 20 });
      await s.go(-15, -21, { h: 5 });
      for (let k = 0; k < 6 && !dry(); k++) { await p.shoot(ring('low')); if (!dry()) p.log(`a ${S().activeSpell} at the low bell met nothing: ${Math.round(S().mana)} mana, ${JSON.stringify(see.eye())}, looking ${JSON.stringify(see.looks())}`); }
      await p.until(dry, 3, 'the low bell to ring through the bars');
      await p.seconds(4);
      // The dry floor, its guard, and the sand in the east wall.
      await s.go(-8, -20.5, { h: 5 });
      await s.go(-4.5, -27.5, { h: 5 });
      await s.go(4.5, -27.2, { h: 0, limit: 15 });
      await p.fight({ m: 16, limit: 90, spells: false, done: () => !dry() });
      if (dry()) { await s.go(4, -19, { h: 0 }); await p.fight({ m: 16, limit: 60, spells: false, done: () => !dry() }); }
      if (dry()) break;
      if (i > 1) p.fail('three times the hall was dry, and three times a blow of the fight filled it');
      p.log('a blow of the fight rang the high bell, and the hall filled');
    }
    await s.go(7.5, -20.5, { h: 0 });
    for (let k = 0; k < 12 || (k < 48 && s.goal() === 'mission.bell.go.plug'); k++) { await p.dig(s.at(10.5 + (k % 2), 0.4 + (k % 3), -20.5)); if (k >= 12) await p.seconds(0.5); }
    await s.go(13.5, -20.5, { h: 0 });
    for (let i = 0; i < 4 && s.record().tide !== 2; i++) await p.shoot(ring('high'));
    await p.until(() => s.record().tide === 2, 3, 'the high bell to bring the water up');
    await p.seconds(5);
    await s.go(16.2, -20.5, { h: 10, limit: 12 });
    await s.use(() => s.record().power, 'the bell\'s tongue to be taken from its chest');
    // The Toll breaks the wall, and beside the great bell calls the water out.
    await s.push(13.6, -20.5, 3);
    await p.heavy(s.at(10.5, 11.5, -20.5));
    await p.seconds(1);
    await s.go(8, -20.5, { h: 10, limit: 12 });
    await s.go(7.5, -17, { h: 10 });
    await s.go(4, -14, { h: 10 });
    await s.go(0.5, -13.5, { h: 10 });
    await s.go(0.5, -16.2, { h: 10, within: 0.9 });
    // The next is not begun while the last is still falling: it would be taken for the same press.
    for (let i = 0; i < 4 && !s.record().tolled; i++) { await p.heavy(s.at(0.5, 10.5, -20.5)); for (let k = 0; k < 8 && !s.record().tolled; k++) await p.seconds(0.2); }
    await p.until(() => s.record().tolled, 3, 'the great bell to answer');
    await p.seconds(5);
    // The Warden: its crust comes off to a heavy blow, and it is hurt while it is off.
    const warden = () => s.mobs().find((e) => e.warden);
    await p.until(warden, 5, 'the Warden');
    await s.go(3, -22.5, { limit: 15, within: 1.5 });
    // Whoever falls to it stands up out there, over the hall. It may be gone meanwhile, and another comes up for whoever is in the hall: down the stair again.
    const down = async () => {
      if (!S().isAlive) await p.rise();
      p.log('fell to the Warden, and goes down to it again');
      await s.go(0.5, 7, { within: 3, limit: 120, fight: true });
      await s.go(0.5, 4.2, { within: 1 });
      await s.go(0.5, -13.5, { h: 10, limit: 30, within: 0.9 });
      await s.go(0.5, -16.2, { h: 10, within: 0.9 });
      await s.go(3, -22.5, { limit: 15, within: 1.5 });
      await p.until(() => warden() || s.record().warden, 8, 'the Warden to come up again');
    };
    for (let i = 0; i < 60 && !s.record().warden; i++) {
      if (!S().isAlive || s.here().h > 14) { await down(); continue; }
      const e = warden(), near = () => ({ x: e.position.x, y: e.position.y + 0.8, z: e.position.z });
      if (!e) { await p.seconds(0.5); continue; }
      if (e.crusted) { await p.walk(near, { within: 2.8, limit: 20, fight: false, what: 'the Warden' }); await p.heavy(near); } else await p.fight({ m: 14, limit: 5, done: () => warden()?.crusted || s.record().warden });
    }
    await p.until(() => s.record().warden, 2, 'the Warden to fall');
    // The treasure, and the well home.
    await p.seconds(1);
    await s.go(0.5, -29, { limit: 15 });
    await s.go(0.5, -35, { h: 0 });
    await s.use(() => s.record().done, 'the treasure to open');
    await p.seconds(1);
    await s.go(0.5, -41.5, { limit: 12, within: 0.9 });
    await p.seconds(5);
    await s.go(0.5, -47, { limit: 15 });
    return { picks, falls: p.tally.falls };
  },
});
