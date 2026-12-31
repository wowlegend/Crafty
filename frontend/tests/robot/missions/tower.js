import { missionLeg } from './_site.js';
import * as plan from '../../../src/missions/tower/plan.ts';

export const tower = missionLeg('tower', {
  does: 'the Upside-Down Tower: it is turned over by its glasses, room by room, the tortoise is beaten on its back, and the hook is won',
  foot: { x: 0, z: 14, within: 2 },
  async play(p, s, { S }) {
    // Where the feet are in the tower's own frame, and which way up it stands.
    const feet = () => { const b = s.here(), copy = plan.copyAt(b.h); return { copy, ...plan.toOwn(copy, b) }; };
    const spot = (o) => { const l = plan.toCopy(feet().copy, o); return s.at(l.x, l.h, l.z); };
    const go = (x, z, o) => { const l = plan.toCopy(feet().copy, { x, n: 0, z }); return s.go(l.x, l.z, o); };
    const glass = (id) => (id === 'great' ? plan.GREAT_GLASS : plan.glassMiddle(plan.GLASSES.find((g) => g.id === id)));
    const turn = async (id) => {
      const was = feet().copy;
      await p.seconds(2);
      for (let i = 0; i < 4 && feet().copy === was; i++) await p.hit(spot(glass(id)));
      if (feet().copy === was) p.fail(`a blow on the glass ${id} did not turn the tower`);
      await p.seconds(1.8);
      if (Math.abs(S().gameCamera.rotation.z) > 0.05) p.fail('the view stayed on its side after the tower turned');
    };
    // The attic's hole, once its ceiling is above: whoever is still up there has turned it back, or missed the hole.
    const attic = async () => {
      for (let i = 0; i < 4 && feet().n > 36; i++) {
        if (feet().copy === 'up') await turn('great');
        await go(-3.5, 0.5, { within: 0.35 }); await p.seconds(1.5);
      }
      if (feet().n > 36) p.fail(`no way down the attic's hole: ${JSON.stringify(feet())}`);
    };
    const rooms = async () => {
      // The library, its plate from under the gallery.
      // A turn in the wrong place comes down in the thorns, and back by the other glass: anyone may need a second go.
      for (let i = 0; i < 4 && !s.record().library; i++) {
        await go(0.8, 0.5); await go(0.6, 1); await go(-3, -1.2); await go(-3, -3.4, { within: 0.5 });
        await turn('l1');
        if (Math.abs(feet().n - plan.PLATE.n) < 0.5) { await go(plan.PLATE.x, plan.PLATE.z, { within: 0.5 }); await p.seconds(1); }
        if (s.record().library) break;
        p.log(`turned the library from the wrong place: ${JSON.stringify(feet())}`);
        await p.seconds(4);
        await go(2.6, 4.2, { within: 1, limit: 15 }); // a glass is struck from four metres at most
        await turn('l3');
      }
      await p.until(() => s.record().library, 1, 'the library\'s plate to go down');
      await go(-4.4, 1.8);
      await turn('l2');
      await go(0.5, 4.5); await p.seconds(2);
      // The rolling stone.
      const stone = () => spot(plan.stoneAt(s.record().stone, feet().copy));
      const roll = async (ix, iz) => { for (let i = 0; i < 4 && !(s.record().stone.ix === ix && s.record().stone.iz === iz); i++) await p.hit(stone()); if (s.record().stone.ix !== ix || s.record().stone.iz !== iz) p.fail(`the stone would not roll to ${ix},${iz}: ${JSON.stringify(s.record().stone)}`); };
      await go(-2, 2); await go(-3.4, -0.6); await go(-5.6, -1); await go(-5.7, -3.6, { within: 0.5 });
      for (let k = 1; k <= 4; k++) { await roll(k, 0); if (k < 4) await go(-5.7 + 2 * k, -4, { within: 0.5 }); }
      await go(1.6, -1.6);
      await turn('w1');
      await go(1.8, -4.6); await go(2.4, -5.7, { within: 0.5 }); await go(3.7, -5.5, { within: 0.5 });
      for (let k = 1; k <= 4; k++) { await roll(4, k); if (k < 4) await go(4, -5.6 + 2 * k, { within: 0.5 }); }
      await go(1.4, 1); await go(-1.4, 1);
      await turn('w2');
      await p.until(() => s.record().works, 4, 'the stone to land on its plate');
    };
    // The hall and its keeper: turned over it lies on its back, and only then is it hurt.
    const keeper = () => s.mobs().find((m) => m.keeper);
    const inHall = () => { const f = feet(); return S().isAlive && f.n < 11 && Math.hypot(f.x, f.z) < 12; };
    /** Down to it from the way in. Whoever fell to it stands up out there, and with every hatch open it is one turn and three holes. */
    const down = async () => {
      if (!S().isAlive) await p.rise();
      await s.go(0, 12, { limit: 60 }); await s.go(0, 3.4, { limit: 15 });
      await p.until(() => s.record().seen, 3, 'the tower to be seen from inside');
      await attic();
      if (s.record().works) { await go(0.8, 0.5); await go(0.5, 4.5); await p.seconds(2); } else await rooms();
      await go(-1.5, 2.5); await go(-3.5, 2.5); await p.seconds(2);
    };
    await down();
    await p.until(keeper, 5, 'the tortoise');
    let side = null, left = 100, turns = 0;
    for (let i = 0; i < 60 && !s.record().keeper; i++) {
      if (!inHall()) { p.log(`fell to the tortoise, which had ${left} of a hundred left after ${turns} turns`); await down(); }
      const e = keeper();
      if (!e) { await p.seconds(0.5); continue; }
      left = Math.round((e.health / e.maxHealth) * 100);
      if (e.crusted) {
        const was = feet().copy;
        side = was === 'down' ? 'h1' : 'h3';
        await s.push(...((l) => [l.x, l.z])(plan.toCopy(was, { x: 5.4, n: 0, z: side === 'h1' ? -0.6 : 1.2 })), 6);
        for (let k = 0; k < 30 && inHall() && feet().copy === was; k++) { await p.hit(spot(glass(side))); await p.seconds(1); }
        if (inHall()) { turns += 1; await p.seconds(1.5); }
      }
      await p.fight({ m: 20, limit: 12, done: () => !inHall() || !keeper() || keeper().crusted || s.record().keeper });
    }
    await p.until(() => s.record().keeper, 2, 'the tortoise to fall');
    await p.seconds(3); // it may have fallen with the tower on its way over
    if (feet().copy === 'up') { await go(5.4, 1.2); await turn('h3'); }
    await p.seconds(1);
    await go(0, -7, { limit: 15 }); await go(0, -11.2);
    await s.use(() => s.record().done, 'the hook to be taken');
    await go(0, -7); await go(5, -2.6);
    await turn('h1');
    // Up to the front door by the hook, off by the way in, and round: straight home is back through the door. Whoever is met out there can
    // push the player in again, and down: then once more.
    const up = () => Math.abs(feet().n - plan.FRONT.n[1]) < 0.5;
    for (let i = 0; ; i++) {
      await go(0, 1);
      await p.face(spot({ x: 0, n: 5.6, z: 9 }));
      p.hands.hook(true); await p.step(3); p.hands.hook(false);
      await p.seconds(2.5);
      if (!up()) p.fail(`the hook did not carry the player to the front door: ${JSON.stringify(feet())}`);
      try {
        await go(0, 14.6);
        for (const [x, z] of [[0, 40], [44, 30]]) await p.walk(s.at(x, 0, z), { within: 5, limit: 60, reach: 8, what: 'the way off the tower\'s terrace' });
        break;
      } catch (e) {
        const at = feet();
        if (i || Math.hypot(at.x, at.z) > 12 || up()) throw e;
        p.log('back inside and down from the front door: up by the hook again');
      }
    }
    return { turns, falls: p.tally.falls };
  },
});
