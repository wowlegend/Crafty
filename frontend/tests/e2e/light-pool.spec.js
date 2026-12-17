import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// CASTS AND CHESTS NO LONGER CHANGE THE LIGHT COUNT, SO NO LIT SHADER RE-LINKS (plan 2026-10-27-crafty-steady-cool,
// item i; refute F3).
//
// tests/gates/light-pool-gates drives the pool's per-frame assignment over real three objects. What it cannot see: that
// every site in the running game (each projectile and impact, each chest beacon) now borrows from the
// pool and none mounts a raw pointLight — which is exactly what keeps three's NUM_POINT_LIGHTS, and so the linked
// program set, constant. The instrument: the lights-state version lit materials are drawn under (DEV readPostFx
// litLightsVersion, render/litStateVersion.js) and the scene's point-light count, across 20 real casts (the F key) and
// chests added and removed through the store list TreasureChestsRender draws. The version moves exactly when lit shaders
// re-link for a light count and never moves back, so a raw light that mounted between two reads still shows; and the
// spec mounts one raw light itself at the end to see the version move. renderer.info.programs was the instrument until
// 2026-12-17: it counts every live program, so effects that build and dispose a material moved it by one or two with
// five point lights in every sample (main fd881a25 and PR #125, 115 -> 116, 101 -> 103). It is logged per round and
// stays the instrument under WebGPU, which keeps no lights-state record.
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
//   E3 the impact light back on a raw <pointLight ref={lightRef}> (spellVfx) -> RED expected: "lit shaders re-linked"
//   E0 identity (a comment edit in lightPool.jsx)                           -> must SURVIVE
// A QUARTER-SIZE CANVAS. The spec reads no pixel, only counts (programs, point lights, pool requests), and on slow WebGPU
// runners its rounds ran 5 to 43 s at the suite's 0.5 cap and it outlived its 300 s budget (CI run 48085400027; PR #113's
// run 48056345441, shard 5/8, 3 of 3); a program's link does not depend on the buffer's size.
test.use({ e2eDprCap: 0.25 });

test('20 casts and chest spawns re-link no lit shader and leave the point-light count unchanged', async ({ page }) => {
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
  // The lights-state version lit materials were drawn under (render/litStateVersion.js); null under WebGPU.
  const litVersion = () => page.evaluate(() => window.__craftyTest.call('readPostFx').litLightsVersion ?? null);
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
      const { programs, litLightsVersion } = call('readPostFx');
      const mobs = call('readMobs').filter((m) => m.health > 0).map((m) => m.type).sort().join(',');
      return { seen: seenOn !== null, frames, requests, lights, ms: Math.round(performance.now() - t0), programs, litV: litLightsVersion ?? null, mobs };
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
  const v0 = await litVersion();
  const l0 = await page.evaluate(() => {
    let n = 0;
    window.__threeScene.traverse((o) => { if (o.isPointLight) n += 1; });
    return n;
  });
  expect(p0, 'SETUP: readPostFx reports no program count').toBeGreaterThan(0);
  phase.warm = Date.now() - tWarm;

  const samples = [];
  const versions = [];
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
    versions.push(r.litV);
    rounds.push(`${Date.now() - tRound}/${r.frames}/${r.programs}[${r.mobs}]`);
  }
  await chests(0);
  await settle(1500, 5);
  const p1 = await programs();
  const v1 = await litVersion();
  // THE INSTRUMENT'S OWN RED: one raw point light mounted for a few drawn frames must move the version, or a steady
  // version above proves nothing. Read, then the light is removed.
  const vRaw = v0 === null ? null : await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const scene = window.__threeScene;
    let Ctor = null;
    scene.traverse((o) => { if (!Ctor && o.isPointLight) Ctor = o.constructor; });
    const raw = new Ctor(0xffffff, 0, 1);
    scene.add(raw);
    for (let i = 0; i < 3; i++) await frame();
    const v = window.__craftyTest.call('readPostFx').litLightsVersion ?? null;
    scene.remove(raw);
    for (let i = 0; i < 2; i++) await frame();
    return v;
  });
  const where = JSON.stringify({ p0, p1, v0, v1, vRaw, l0, samples, versions, projectilesSeen, requestsPeak });
  console.log(`light-pool: ${where}`);
  console.log(`[light-pool] boot ${phase.boot} ms, warm-up ${phase.warm} ms, rounds (ms/frames/programs[live mobs]) ${rounds.join(' ')}, total ${Date.now() - t0} ms`);

  // PRESENCE: the casts and the chests really happened, or nothing above was exercised.
  expect(projectilesSeen, `SETUP: no cast produced a projectile — the F key never cast: ${where}`).toBeGreaterThan(0);
  expect(requestsPeak, `SETUP: no light was ever requested from the pool — no chest beacon or spell light mounted: ${where}`).toBeGreaterThan(0);
  expect(new Set(samples).size === 1 && samples[0] === l0, `the point-light count changed during play: ${where}`).toBe(true);
  if (v0 === null) {
    // WebGPU keeps no lights-state record to read; its program count is the instrument there.
    expect(p1, `renderer.info.programs changed across 20 casts and chest spawns: ${where}`).toBe(p0);
  } else {
    expect(vRaw !== null && vRaw !== v1, `INSTRUMENT: a raw point light did not move the lights-state version, so a steady one proves nothing: ${where}`).toBe(true);
    expect(versions.every((v) => v === v0) && v1 === v0, `the lit shaders re-linked for a light-count change during 20 casts and chest spawns: ${where}`).toBe(true);
  }
});
