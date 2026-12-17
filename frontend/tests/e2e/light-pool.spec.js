import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// CASTS AND CHESTS NO LONGER CHANGE THE LIGHT COUNT, SO NO LIT SHADER RE-LINKS (plan 2026-10-27-crafty-steady-cool,
// item i; refute F3).
//
// tests/gates/light-pool-gates drives the pool's per-frame assignment over real three objects. What it cannot see: that
// every site in the running game (each projectile and impact, each chest beacon) now borrows from the
// pool and none mounts a raw pointLight — which is exactly what keeps three's NUM_POINT_LIGHTS, and so the linked
// program set, constant. The instrument: renderer.info.programs (DEV readPostFx) and the scene's point-light count,
// across 20 real casts (the F key) and chests added and removed through the store list TreasureChestsRender draws.
// The cast hand carries no light: the first-person hands draw in the viewmodel scene, which this does not
// count, and their ember is an HDR colour the bloom carries (render/viewmodel.js).
//
// THE TIER IS HELD: the pool size is per tier, and on CI's software renderer the governor would decline mid-run, which
// changes the light count for a reason this spec is not about. So the governor is settled first (two declines through
// governorSignal: high -> med -> low, then no further step is possible), and the run happens at a fixed tier.
//
// Mutation-Proof: NOT YET RUN — this lane does not run e2e (port 4179 and the browser belong to the command session).
// Intended batch, via scripts/dev/mutate-e2e.sh:
//   E1 a projectile's light back on a raw <pointLight> (spellVfx.jsx)       -> RED expected: "the point-light count changed"
//   E2 the chest beacon back on a raw <pointLight> (Terrain.jsx)            -> RED expected: "the point-light count changed"
//   E3 the impact light back on a raw <pointLight ref={lightRef}> (spellVfx) -> RED expected: "programs changed"
//   E0 identity (a comment edit in lightPool.jsx)                           -> must SURVIVE
// A QUARTER-SIZE CANVAS. The spec reads no pixel, only counts (programs, point lights, pool requests), and on slow WebGPU
// runners its rounds ran 5 to 43 s at the suite's 0.5 cap and it outlived its 300 s budget (CI run 48085400027; PR #113's
// run 48056345441, shard 5/8, 3 of 3); a program's link does not depend on the buffer's size.
test.use({ e2eDprCap: 0.25 });

test('20 casts and chest spawns leave renderer.info.programs and the point-light count unchanged', async ({ page }) => {
  test.setTimeout(300000);
  const t0 = Date.now();
  const phase = {};
  await bootDev(page);
  await startPlayActive(page);
  phase.boot = Date.now() - t0;
  await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'high'));
  await page.evaluate(() => { window.__craftyTest.call('governorSignal', 'decline'); window.__craftyTest.call('governorSignal', 'decline'); });
  const gov = await page.evaluate(() => window.__craftyTest.call('readGovernor'));
  expect(gov.settled, `SETUP: the governor did not settle — the tier could move mid-run: ${JSON.stringify(gov)}`).toBe(true);

  const programs = () => page.evaluate(() => window.__craftyTest.call('readPostFx').programs);
  // WHICH program came or went, by material type, so a moved count names its source in the failure line
  // (REVIEW:w2f:light-pool-first-attempt-programs).
  const kinds = () => page.evaluate(() => window.__craftyTest.call('readPostFx').programKinds || []);
  const kindDiff = (from, to) => {
    const tally = (list) => list.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
    const f = tally(from), t = tally(to);
    return [...new Set([...f.keys(), ...t.keys()])]
      .map((k) => [k, (t.get(k) || 0) - (f.get(k) || 0)]).filter(([, d]) => d !== 0)
      .map(([k, d]) => `${d > 0 ? '+' : ''}${d} ${k}`);
  };
  const chests = (n) => page.evaluate((count) => {
    const p = window.useGameStore.getState().playerPosition;
    const list = Array.from({ length: count }, (_, i) => ({ id: `e2e-chest-${i}`, position: [p.x + 3 + i, p.y, p.z + 3], opened: false }));
    window.useGameStore.setState({ treasureChestsList: list });
  }, n);
  // A wait of `ms` wall time AND `frames` drawn frames: a mount or a shader link happens on a drawn frame, and a runner
  // that takes seconds over one can let a wall-time wait end before any frame drew.
  const settle = (ms, frames) => page.evaluate(async ({ ms, frames }) => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const t0 = performance.now();
    let n = 0;
    while (n < frames || performance.now() - t0 < ms) { await frame(); n++; }
    return n;
  }, { ms, frames });
  // ONE CAST, READ IN THE PAGE. The projectile is pushed when the key goes down (castSpell), and a fireball that meets
  // the ground can burst inside the first frame, so the cast is found by its id in the live list OR the spent record
  // (readSpentProjectiles), never by the live list alone at a wall-time instant: at a quarter-size canvas no read 700 ms
  // after the press found a live one (0 of 20, CI run 48085400027), and on slower runners 6 to 16 of 20 did. The reads
  // come two drawn frames after the cast is seen and at least 700 ms after the press (the cast cooldown is 333 ms), in
  // one page task, so the point-light count is read with the cast's light requested from the pool.
  const castAndRead = async () => {
    const before = await page.evaluate(() => {
      const s = window.useGameStore.getState();
      s.setMana(s.maxMana);
      const ids = [...window.__craftyTest.call('readProjectiles'), ...window.__craftyTest.call('readSpentProjectiles')].map((p) => p.id);
      return Math.max(-1, ...ids);
    });
    await page.keyboard.press('KeyF');
    return page.evaluate(async ({ before, seekFrames }) => {
      const call = (n) => window.__craftyTest.call(n);
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const out = () => [...call('readProjectiles'), ...call('readSpentProjectiles')].some((p) => p.id > before);
      const t0 = performance.now();
      let frames = 0;
      let seenOn = out() ? 0 : null;
      let requests = call('readLightPool').requests;
      while ((seenOn === null && frames < seekFrames) || (seenOn !== null && frames < seenOn + 2) || performance.now() - t0 < 700) {
        await frame();
        frames++;
        if (seenOn === null && out()) seenOn = frames;
        requests = Math.max(requests, call('readLightPool').requests);
      }
      let lights = 0;
      window.__threeScene.traverse((o) => { if (o.isPointLight) lights += 1; });
      const programs = call('readPostFx').programs;
      const mobs = call('readMobs').filter((m) => m.health > 0).map((m) => m.type).sort().join(',');
      return { seen: seenOn !== null, frames, requests, lights, ms: Math.round(performance.now() - t0), programs, mobs };
    }, { before, seekFrames: 10 });
  };

  // WARM-UP: one of everything, so every first-use program has linked.
  const tWarm = Date.now();
  await castAndRead();
  await chests(3);
  await settle(1500, 5);
  await chests(0);
  await settle(1500, 5);
  const p0 = await programs();
  const k0 = await kinds();
  const l0 = await page.evaluate(() => {
    let n = 0;
    window.__threeScene.traverse((o) => { if (o.isPointLight) n += 1; });
    return n;
  });
  expect(p0, 'SETUP: readPostFx reports no program count').toBeGreaterThan(0);
  phase.warm = Date.now() - tWarm;

  const samples = [];
  const rounds = [];
  let projectilesSeen = 0;
  let requestsPeak = 0;
  for (let i = 0; i < 20; i++) {
    const tRound = Date.now();
    if (i % 4 === 0) await chests(i % 8 === 0 ? 4 : 0);
    const r = await castAndRead();
    projectilesSeen += r.seen ? 1 : 0;
    requestsPeak = Math.max(requestsPeak, r.requests);
    samples.push(r.lights);
    rounds.push(`${Date.now() - tRound}/${r.frames}/${r.programs}[${r.mobs}]`);
  }
  await chests(0);
  await settle(1500, 5);
  const p1 = await programs();
  const moved = kindDiff(k0, await kinds());
  const where = JSON.stringify({ p0, p1, l0, samples, projectilesSeen, requestsPeak, moved });
  console.log(`light-pool: ${where}`);
  console.log(`[light-pool] boot ${phase.boot} ms, warm-up ${phase.warm} ms, rounds (ms/frames/programs[live mobs]) ${rounds.join(' ')}, total ${Date.now() - t0} ms`);

  // PRESENCE: the casts and the chests really happened, or nothing above was exercised.
  expect(projectilesSeen, `SETUP: no cast produced a projectile — the F key never cast: ${where}`).toBeGreaterThan(0);
  expect(requestsPeak, `SETUP: no light was ever requested from the pool — no chest beacon or spell light mounted: ${where}`).toBeGreaterThan(0);
  expect(new Set(samples).size === 1 && samples[0] === l0, `the point-light count changed during play: ${where}`).toBe(true);
  expect(p1, `renderer.info.programs changed across 20 casts and chest spawns: ${where}`).toBe(p0);
});
