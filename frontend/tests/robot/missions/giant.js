// giant.js: the giant, as whoever has read its goal line fights it: up the vines, at the crystals, off its feet when it bucks, out of
// what is marked on the sand; then the treasure in its crown, the light home, the ring closing, and the game's own ending.
import { HOME_RING } from '../../../src/world/hubLayout.ts';
import { VINES, shellAt, shellPoint, shellTop } from '../../../src/missions/giant/plan.ts';
import { toBody } from '../../../src/game/movingGround.ts';
import { STORY, stepDone } from '../../../src/game/story.ts';

const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Where the player is on it, and one step at a time of the way up: the vine nearest by, up it, and on to the next cliff's. */
function climber(p, see, goal = null) {
  const { S, body, mission } = see;
  const run = () => mission('giant');
  const where = () => {
    const b = body(), q = toBody(run().colliders().shell, { x: b.x, y: b.feet, z: b.z }), { r, a } = shellAt(q.x, q.z), top = shellTop(q.x, q.z);
    return { r, a, y: q.y, top, q, on: r < 27.6 && q.y > top - 1.3 };
  };
  let side = 1, stuck = 0, last = null, turnTo = null, tick = 0, jumpUntil = 0;
  const way = () => {
    const w = where(), b = body();
    const tier = w.y < 1.2 && w.r > 26.6 ? 0 : w.y < 7.2 && w.r > 20.4 ? 1 : w.y < 13.2 && w.r > 12.7 ? 2 : 3;
    const row = [VINES.slice(0, 5), VINES.slice(5, 11), VINES.slice(11)][tier];
    let to = shellPoint(0, 0, 0);
    if (row) {
      turnTo = turnTo && row.includes(turnTo) ? turnTo : row.reduce((x, v) => (near(v.a, w.a) < near(x.a, w.a) ? v : x));
      // Round the ring to under the vine first, then at the wall.
      const ring = [Math.max(31, Math.min(w.r, 36)), 23.4, 15.4][tier], off = Math.atan2(Math.sin(turnTo.a - w.a), Math.cos(turnTo.a - w.a));
      to = near(turnTo.a, w.a) * w.r < 1.6 ? shellPoint(turnTo.to[0] - 0.8, 0, turnTo.a) : shellPoint(ring, 0, w.a + Math.sign(off) * Math.min(Math.abs(off), 0.35));
    }
    const g = goal && !row ? goal : run().bodyWorld(to), aim = Math.atan2(g.x - b.x, g.z - b.z) + (stuck > 0.35 ? side * 1.1 : 0), e = see.eye();
    const err = p.aim({ x: e.x + Math.sin(aim) * 5, y: e.y - 0.2, z: e.z + Math.cos(aim) * 5 });
    p.hands.move({ f: err < 0.7 ? 1 : 0 });
    const q = w.q, t = p.now();
    stuck = last && err < 0.7 && Math.hypot(q.x - last.x, q.y - last.y, q.z - last.z) < 0.045 ? stuck + 0.033 : Math.max(0, stuck - 0.0165);
    if (stuck > 0.12 && (tick++ * 0.618) % 1 < 0.2) jumpUntil = t + 120;
    p.hands.jump(t < jumpUntil);
    if (stuck > 1.6) { stuck = 0; side = -side; turnTo = null; }
    last = q;
    return w;
  };
  return { run, where, way, S };
}

/** Up it while it sleeps, or lies down again, until `done()`; on its crown to `goal`, or to the middle. */
export async function climbUp(p, see, done, what, { limit = 150, goal = null } = {}) {
  const c = climber(p, see, goal);
  await p.until(() => c.run()?.colliders?.()?.shell, 20, 'the hill to be there to climb');
  for (let t = 0; t < limit; t += 0.033) {
    if (!c.S().isAlive) { p.hands.rest(); await p.rise(); }
    if (done()) { p.still(); return; }
    c.way();
    await p.step();
  }
  const w = c.where();
  p.fail(`climbing to ${what} took over ${limit} s: ${w.r.toFixed(1)} m out at ${((w.a * 180) / Math.PI).toFixed(0)} degrees, ${w.y.toFixed(1)} up`);
}

export const giant = {
  name: 'giant', limit: 900,
  does: 'the giant wakes under the X, is climbed and broken crystal by crystal, its treasure is taken; the light of the map carries the player home, the ring closes, and the ending comes and lets them go on',
  async play(p, see) {
    const { S, body } = see;
    const c = climber(p, see), { run } = c, rec = () => run().record();
    // It is the last of the story: where an earlier leg stopped, it rightly sleeps on, and the last spade found the pirates' own chest.
    const undone = STORY.filter((id) => id !== 'giant' && !stepDone(S(), id));
    if (undone.length) p.fail(`not played: the giant sleeps until ${undone.join(' and ')} is done, and the robot stopped there`);
    await p.until(run, 20, 'the giant to be there');
    // The last spade wakes it. On from a save it lies as it was left, and the game says to open the chest on its crown.
    for (let t = 0; t < 6 && !run().fight() && !rec().open; t += 0.033) await p.step();
    if (!run().fight() && !rec().open) {
      p.log(`it sleeps, and the game says ${run().goal()}`);
      await climbUp(p, see, () => run().goal() === 'mission.giant.go.open', 'the chest on its crown', { goal: { x: run().site().x + 3.1, z: run().site().z } }); // beside what stands in the middle (run.ts CHEST)
      await p.talk();
      await p.until(() => run().fight(), 6, 'the giant to wake under whoever opens its chest, every place being mended and the dragon slain');
    }
    const seen = { acts: {}, falls: 0, thrown: 0 };
    let n = -1, swingAt = 0, jumpUntil = 0, on = false;
    for (let t = 0; t < 900 && !rec().open; t += 0.033) {
      if (!S().isAlive) { seen.falls += 1; p.hands.rest(); if (seen.falls > 8) p.fail(`fell nine times to the giant: ${JSON.stringify(seen)}`); await p.rise(); }
      const f = run().fight();
      if (!f) { if (rec().open) break; p.fail('the giant lay down again with its crystals whole'); }
      if (f.n !== n && ['slam', 'swat', 'buck'].includes(f.act) && !seen.acts[f.act]) await p.picture(`giant ${f.act}`);
      if (f.n !== n) { n = f.n; seen.acts[f.act] = (seen.acts[f.act] ?? 0) + 1; }
      if (f.act === 'settle' || f.act === 'rise') { p.still(); await p.step(); continue; }
      const s = run().into(), w = c.where(), b = body(), site = run().site(), ms = p.now();
      const me = { x: b.x - site.x, y: b.feet - site.floor, z: b.z - site.z }; // the fight's own metres
      if (on && !w.on && me.y < 3) seen.thrown += 1;
      on = w.on;
      const mark = !on && me.y < 3 && run().marks().find((m) => m.at > s && m.at - s < m.lead && Math.hypot(m.x - me.x, m.z - me.z) < m.r + 1.2);
      if (mark) {
        const a = Math.atan2(me.x - mark.x, me.z - mark.z), e = see.eye();
        const err = p.aim({ x: e.x + Math.sin(a) * 5, y: e.y - 0.2, z: e.z + Math.cos(a) * 5 });
        p.hands.move({ f: err < 0.9 ? 1 : 0 });
      } else if (on && w.r < 7.5 && f.crystal < 4) {
        const g = run().bodyWorld(run().target()), d = Math.hypot(g.x - b.x, g.z - b.z), dodge = f.act === 'swat' && s > 0.5 && s < 1.7;
        const err = p.aim({ x: g.x, y: g.y + 1.4, z: g.z });
        p.hands.move({ f: dodge ? -1 : d > 2.6 && err < 0.7 ? 1 : 0 });
        if (!dodge && d < 3.8 && err < 0.5 && ms > swingAt) { swingAt = ms + 450; p.tally.swings += 1; p.hands.primary(true); await p.step(); p.hands.primary(false); }
      } else c.way();
      const wave = run().wave();
      if ((on && f.act === 'buck' && s > 1.0 && s < 1.15) || (wave !== null && !on && Math.abs(Math.hypot(me.x - run().pose.x, me.z - run().pose.z) - wave) < 4)) jumpUntil = ms + 150;
      if (ms < jumpUntil) p.hands.jump(true);
      await p.step();
      if (jumpUntil && ms >= jumpUntil) { p.hands.jump(false); jumpUntil = 0; }
    }
    p.hands.rest();
    if (!rec().open) p.fail(`fifteen minutes and the giant still stands: ${JSON.stringify({ ...seen, fight: run().fight() })}`);
    p.log(`the giant lies down: ${JSON.stringify(seen)}`);
    await p.until(() => !run().fight(), 30, 'the giant to lie still');
    await climbUp(p, see, () => { const w = c.where(); return w.r < 2.4 && w.y > 13; }, 'the treasure in its crown');
    await p.picture('treasure');
    await p.talk();
    await p.until(() => rec().done, 3, 'the treasure to be taken');
    await p.until(() => !S().missionShot, 12, 'the film of the treasure to end');
    if (S().endingPending) p.fail('the ending came on the island, before the ring closed');
    if (p.hands.kind === 'keys') p.hands.key('KeyM'); else if (p.hands.kind === 'pad') p.hands.press('l2', 'down'); else await p.tap('map-open');
    await p.until(() => S().showLandMap, 5, 'the map of the land');
    await p.tap('land-home'); await p.tap('land-go');
    await p.until(() => Math.hypot(body().x - HOME_RING.x, body().z - HOME_RING.z) < 16 && !S().journey && !S().resumeSpawn, 60, 'the light to carry them home');
    await p.until(() => S().missions.mend?.ring?.giant === true, 60, 'the last piece to rise');
    await p.picture('ring whole');
    await p.until(() => S().endingPending, 40, 'the ending to come as the ring closes');
    await p.show('ending-screen', 6);
    await p.until(() => document.querySelector('[data-testid="ending-choices"][data-awake]'), 20, 'the ending\'s choices');
    await p.tap('ending-stay');
    await p.until(() => !S().endingPending, 4, 'the ending to let the player go on');
    await p.play();
    await p.walk({ x: body().x + 6, z: body().z }, { within: 3, limit: 20, fight: false }).catch(() => p.still());
    if (!S().gameWon) p.fail('the treasure is taken and the world is not won');
    return { ...seen, level: S().level };
  },
};
