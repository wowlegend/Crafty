import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE GPU'S MEMORY AND SHADERS HOLD STILL WHILE THE GAME IS PLAYED. Two faults a player feels as heat and as stutters:
//   standing still, a store change that re-renders the scene rebuilt the post-processing chain, once a mana tick: an M3 Max
//     laptop ran its fans flat out and an iPad's picture broke;
//   a cast or a chest that mounted a light of its own changed three's light count, and every lit shader re-linked for it.
//
// STANDING STILL. The WebGL2 calls that ALLOCATE are wrapped before the page loads and counted across TRIGGERS mana
// changes, each followed by a frame the renderer actually DREW (three sets up a render target's storage the first time it
// is bound for a render, so a rebuilt chain allocates on the next drawn frame, not at the commit). An update of an existing
// texture is no allocation and is not counted. Presence: the same counters moved during the boot, and every mana write
// reads back. The mana is written, not waited for, so the count is set by construction and not by the machine's speed.
//
// CASTS AND CHESTS. The version of the lights state lit materials are drawn under (readPostFx litLightsVersion,
// render/litStateVersion.js) moves exactly when lit shaders re-link for a light count and never moves back, so a raw light
// that mounted between two reads still shows; and the spec mounts one raw light itself at the end to see it move. Under
// WebGPU, which keeps no such record, renderer.info.programs is the instrument. The tier is settled first: the pool's size
// is the tier's, and a step mid-run would change the count for a reason this is not about.
const TRIGGERS = 5; // each rebuild costs several depth allocations
const FRAME_WAIT_MS = 60000;
const CASTS = 6;
/** Real casts (the F key) with chests added and removed through the list TreasureChestsRender draws: the scene's point
 *  lights and the lit shaders stay what they were. */
async function castsAndChests(page) {
  await page.evaluate(() => {
    const call = (...a) => window.__craftyTest.call(...a);
    call('setQualityTier', 'high'); call('governorSignal', 'decline'); call('governorSignal', 'decline');
  });
  const gov = await page.evaluate(() => window.__craftyTest.call('readGovernor'));
  expect(gov.settled, `SETUP: the governor did not settle, so the tier could move mid-run: ${JSON.stringify(gov)}`).toBe(true);

  const read = () => page.evaluate(() => {
    let lights = 0;
    window.__threeScene.traverse((o) => { if (o.isPointLight) lights += 1; });
    const { programs, litLightsVersion } = window.__craftyTest.call('readPostFx');
    return { lights, programs, litV: litLightsVersion ?? null };
  });
  const chests = (n) => page.evaluate((count) => {
    const p = window.useGameStore.getState().playerPosition;
    const list = Array.from({ length: count }, (_, i) => ({ id: `e2e-chest-${i}`, position: [p.x + 3 + i, p.y, p.z + 3], opened: false }));
    window.useGameStore.setState({ treasureChestsList: list });
  }, n);
  // `ms` of wall time AND `frames` drawn: a mount or a link happens on a drawn frame, and a slow one can outlast the time.
  const settle = (ms, frames) => page.evaluate(async ({ ms, frames }) => {
    const t0 = performance.now();
    let n = 0;
    while (n < frames || performance.now() - t0 < ms) { await new Promise((r) => requestAnimationFrame(r)); n++; }
  }, { ms, frames });
  // One cast, found by its id in the live list OR the spent record: a fireball that meets the ground can burst inside its
  // first frame. The lights are read in the page two drawn frames after it is seen, so its own has been asked of the pool.
  const castAndRead = async () => {
    const before = await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ isAlive: true, playerHealth: s.maxHealth });
      s.setMana(s.maxMana);
      return Math.max(-1, ...[...window.__craftyTest.call('readProjectiles'), ...window.__craftyTest.call('readSpentProjectiles')].map((p) => p.id));
    });
    await page.keyboard.press('KeyF');
    const cast = await page.evaluate(async ({ before, seekFrames }) => {
      const call = (n) => window.__craftyTest.call(n);
      const out = () => [...call('readProjectiles'), ...call('readSpentProjectiles')].some((p) => p.id > before);
      const t0 = performance.now();
      let frames = 0;
      let seenOn = out() ? 0 : null;
      let requests = call('readLightPool').requests;
      while ((seenOn === null && frames < seekFrames) || (seenOn !== null && frames < seenOn + 2) || performance.now() - t0 < 700) {
        await new Promise((r) => requestAnimationFrame(r));
        frames++;
        if (seenOn === null && out()) seenOn = frames;
        requests = Math.max(requests, call('readLightPool').requests);
      }
      return { seen: seenOn !== null, requests };
    }, { before, seekFrames: 10 });
    return { ...cast, ...await read() };
  };

  // One of everything first, so every first-use program has linked.
  await castAndRead();
  await chests(3);
  await settle(1500, 5);
  await chests(0);
  await settle(1500, 5);
  const start = await read();
  expect(start.programs, 'SETUP: readPostFx reports no program count').toBeGreaterThan(0);

  const casts = [];
  for (let i = 0; i < CASTS; i++) {
    if (i % 2 === 0) await chests(i % 4 === 0 ? 4 : 0);
    casts.push(await castAndRead());
  }
  await chests(0);
  await settle(1500, 5);
  const end = await read();
  const raw = start.litV === null ? null : await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const scene = window.__threeScene;
    let Ctor = null;
    scene.traverse((o) => { if (!Ctor && o.isPointLight) Ctor = o.constructor; });
    const light = new Ctor(0xffffff, 0, 1);
    scene.add(light);
    for (let i = 0; i < 3; i++) await frame();
    const v = window.__craftyTest.call('readPostFx').litLightsVersion ?? null;
    scene.remove(light);
    return v;
  });
  const where = JSON.stringify({ start, end, raw, casts });
  console.log(`[gl-churn] casts and chests: ${where}`);
  expect(casts.some((c) => c.seen), `SETUP: no cast produced a projectile, so the F key never cast: ${where}`).toBe(true);
  expect(Math.max(...casts.map((c) => c.requests)), `SETUP: no light was ever asked of the pool: ${where}`).toBeGreaterThan(0);
  expect(casts.every((c) => c.lights === start.lights) && end.lights === start.lights, `the point-light count changed during play: ${where}`).toBe(true);
  if (start.litV === null) {
    expect(end.programs, `the program count changed across the casts and chests: ${where}`).toBe(start.programs);
  } else {
    expect(raw !== null && raw !== end.litV, `INSTRUMENT: a raw point light did not move the lights-state version, so a steady one proves nothing: ${where}`).toBe(true);
    expect(casts.every((c) => c.litV === start.litV) && end.litV === start.litV, `the lit shaders re-linked for a light-count change: ${where}`).toBe(true);
  }
}

test.describe('gl churn', () => {
  test.setTimeout(360000);

  test('standing still, five drawn re-renders rebuild no post-processing chain; casts and chests change no light count and re-link no lit shader', async ({ page }) => {
    await page.addInitScript(() => {
      const c = { createTexture: 0, createFramebuffer: 0, createRenderbuffer: 0, texStorage2D: 0, texStorage3D: 0, linkProgram: 0, depthAlloc: 0 };
      window.__glc = c;
      // DEPTH-FORMAT allocations: the post-processing composer's depth texture and depth target — the churn under test.
      // Mobs, labels and particles spawning around a standing player allocate colour textures and link programs; they
      // almost never allocate depth storage, so this count isolates the composer from the living world.
      const DEPTH = new Set([0x81a5, 0x81a6, 0x8cac, 0x88f0, 0x8cad, 0x1902, 0x84f9]); // DEPTH_COMPONENT16/24/32F, DEPTH24_STENCIL8, DEPTH32F_STENCIL8, DEPTH_COMPONENT, DEPTH_STENCIL
      for (const Ctx of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
        if (!Ctx) continue;
        for (const name of Object.keys(c)) {
          if (name === 'depthAlloc') continue;
          const orig = Ctx.prototype[name];
          if (typeof orig !== 'function') continue;
          Ctx.prototype[name] = function (...args) {
            c[name]++;
            if (name === 'texStorage2D' && DEPTH.has(args[2])) c.depthAlloc++;
            return orig.apply(this, args);
          };
        }
        const ti = Ctx.prototype.texImage2D;
        Ctx.prototype.texImage2D = function (...args) { if (DEPTH.has(args[2])) c.depthAlloc++; return ti.apply(this, args); };
        const rs = Ctx.prototype.renderbufferStorage;
        if (rs) Ctx.prototype.renderbufferStorage = function (...args) { if (DEPTH.has(args[1])) c.depthAlloc++; return rs.apply(this, args); };
      }
    });
    await bootDev(page);
    await startPlayActive(page);

    // `frames`: R3F frames DRAWN (FrameCap's DEV hook), null if the hook is not registered. `manaChanges`: every mana
    // change the store has published since the window opened — the writes below plus any regeneration tick.
    const snap = () => page.evaluate(() => ({
      ...window.__glc,
      mana: window.useGameStore.getState().mana,
      tier: window.useGameStore.getState().qualityTier,
      frames: window.__craftyTest.call('readFrameloop')?.frames ?? null,
      manaChanges: window.__manaChanges ?? 0,
    }));
    const boot = await snap();
    expect(boot.createTexture + boot.createFramebuffer, `the wrap is not live — the boot allocated nothing: ${JSON.stringify(boot)}`).toBeGreaterThan(10);
    expect(typeof boot.frames, `SETUP: the readFrameloop hook (FrameCap, DEV) is not registered — no way to see a frame drawn: ${JSON.stringify(boot)}`).toBe('number');

    // Warm up: let the world, the composer and every first-use shader settle.
    await page.waitForTimeout(6000);
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ isAlive: true, playerHealth: s.maxHealth });
      window.__manaChanges = 0;
      window.useGameStore.subscribe((now, prev) => { if (now.mana !== prev.mana) window.__manaChanges += 1; });
    });
    const a = await snap();
    const t0 = Date.now();
    const writes = [];
    for (let i = 0; i < TRIGGERS; i++) {
      const w = await page.evaluate(() => {
        const s = window.useGameStore.getState();
        const to = s.mana >= 50 ? 0 : 50; // a change from the current value, whatever regeneration did meanwhile
        window.useGameStore.setState({ isAlive: true, playerHealth: s.maxHealth });
        s.setMana(to);
        return { from: s.mana, to, read: window.useGameStore.getState().mana, frames: window.__craftyTest.call('readFrameloop').frames };
      });
      if (w.read !== w.to) throw new Error(`SETUP: mana write ${i + 1} of ${TRIGGERS} did not land (${w.from} -> ${w.to}, read ${w.read}) — the re-render trigger never fired`);
      const drawn = await page
        .waitForFunction((f) => window.__craftyTest.call('readFrameloop').frames > f, w.frames, { timeout: FRAME_WAIT_MS, polling: 100 })
        .then(() => page.evaluate(() => window.__craftyTest.call('readFrameloop').frames))
        .catch((e) => {
          throw new Error(`SETUP: the renderer drew no frame within ${FRAME_WAIT_MS} ms of mana write ${i + 1} of ${TRIGGERS} — the re-render never reached the GPU, nothing is measurable: ${e.message}`);
        });
      writes.push({ to: w.to, framesAfter: drawn - w.frames });
      await page.waitForTimeout(1000); // the regeneration's own cadence, on a renderer fast enough to keep it
    }
    const b = await snap();
    const counted = Object.keys(a).filter((k) => !['mana', 'tier', 'frames', 'manaChanges'].includes(k));
    const d = Object.fromEntries(counted.map((k) => [k, b[k] - a[k]]));
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const where = JSON.stringify({ delta: d, writes, manaChanges: b.manaChanges, framesDrawn: b.frames - a.frames, tier: [a.tier, b.tier], secs });
    console.log(`[gl-churn] ${writes.length} mana writes, each followed by a drawn frame, ${b.manaChanges} mana changes in all, over ${secs} s idle: ${where}`); // the denominator, every run

    expect(writes.length, `SETUP: ${writes.length} of ${TRIGGERS} mana re-renders were drawn: ${where}`).toBe(TRIGGERS);
    // THE COMPOSER'S SIGNATURE, measured both ways on this spec (2026-09-23, the first version's 12 s, 5 mana ticks):
    //   before (the composer inline in GameScene)  depth allocations 37, framebuffers 57, textures 94
    //   after  (PostFX + GameScene memoised)        depth allocations  3, framebuffers  7, textures 10
    // The residue is the living world (mobs spawning around a standing player bring new materials). The ceilings
    // leave room for one legitimate rebuild — a tier step by the governor — and none for a rebuild per re-render.
    expect(d.depthAlloc, `idle play allocated ${d.depthAlloc} DEPTH textures across ${TRIGGERS} drawn mana re-renders — the post-processing chain is being rebuilt: ${where}`).toBeLessThanOrEqual(4);
    expect(d.createFramebuffer, `idle play created ${d.createFramebuffer} framebuffers across ${TRIGGERS} drawn mana re-renders: ${where}`).toBeLessThanOrEqual(20);

    await test.step(`${CASTS} casts and the chests around them`, () => castsAndChests(page));
  });
});
