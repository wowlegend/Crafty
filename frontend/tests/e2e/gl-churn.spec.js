import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE GPU'S MEMORY AND SHADERS HOLD STILL WHILE THE GAME IS PLAYED. Two faults a player feels as heat and as stutters:
//   standing still, a store change that re-renders the scene rebuilt the post-processing chain, once a mana tick: an M3 Max
//     laptop ran its fans flat out and an iPad's picture broke;
//   a cast or a chest that mounted a light of its own changed three's light count, and every lit shader re-linked for it.
//
// STANDING STILL. The calls that ALLOCATE on the card are wrapped before the page loads (its device's, or the WebGL 2 context's where there is
// no card) and counted across TRIGGERS mana changes, each followed by a frame the renderer actually DREW (three sets up a target the first
// time it draws into it, so a rebuilt chain allocates on the next drawn frame, not at the commit). Presence: the same counters moved during
// the boot, and every mana write reads back. The mana is written, not waited for, so the count is set by construction and not by the
// machine's speed.
//
// CASTS AND CHESTS. three builds every lit shader again when the scene's count of point lights changes, so it is counted after each. The tier
// is settled first: the pool's size is the tier's, and a step mid-run would change the count for a reason this is not about.
const TRIGGERS = 5; // each rebuild costs several depth allocations
const FRAME_WAIT_MS = 60000;
const CASTS = 6;
/** Real casts (the F key) with chests added and removed through the list TreasureChestsRender draws: the scene's point
 *  lights stay what they were. */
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
    return { lights };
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
  // One cast, seen by the mana it takes. The lights are read in the page two drawn frames after it, so its own has been asked of the pool.
  const castAndRead = async () => {
    await page.evaluate(() => {
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ isAlive: true, playerHealth: s.maxHealth });
      s.setMana(s.maxMana);
      window.__manaBefore = s.maxMana;
    });
    await page.keyboard.press('KeyF');
    const cast = await page.evaluate(async ({ seekFrames }) => {
      const call = (n) => window.__craftyTest.call(n);
      const out = () => window.useGameStore.getState().mana < window.__manaBefore - 5; // more than a rounding, less than any spell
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
    }, { seekFrames: 10 });
    return { ...cast, ...await read() };
  };

  // One of everything first, so every first-use program has linked.
  await castAndRead();
  await chests(3);
  await settle(1500, 5);
  await chests(0);
  await settle(1500, 5);
  const start = await read();

  const casts = [];
  for (let i = 0; i < CASTS; i++) {
    if (i % 2 === 0) await chests(i % 4 === 0 ? 4 : 0);
    casts.push(await castAndRead());
  }
  await chests(0);
  await settle(1500, 5);
  const end = await read();
  const where = JSON.stringify({ start, end, casts });
  console.log(`[gl-churn] casts and chests: ${where}`);
  expect(casts.some((c) => c.seen), `SETUP: no cast took mana, so the F key never cast: ${where}`).toBe(true);
  expect(Math.max(...casts.map((c) => c.requests)), `SETUP: no light was ever asked of the pool: ${where}`).toBeGreaterThan(0);
  expect(casts.every((c) => c.lights === start.lights) && end.lights === start.lights, `the point-light count changed during play: ${where}`).toBe(true);
}

test.describe('gl churn', () => {
  test.setTimeout(360000);

  test('standing still, five drawn re-renders rebuild no post-processing chain; casts and chests change no light count', async ({ page }) => {
    await page.addInitScript(() => {
      const c = window.__made = { textures: 0, depth: 0, buffers: 0, pipelines: 0 };
      const count = (proto, name, seen) => {
        const real = proto?.[name];
        if (typeof real === 'function') proto[name] = function counted(...args) { seen(args); return real.apply(this, args); };
      };
      // DEPTH textures are the post-processing chain's: mobs, labels and particles that come and go round a standing player allocate colour
      // and link programs, and almost never depth, so this count isolates the chain from the living world.
      const Card = window.GPUDevice?.prototype;
      count(Card, 'createTexture', ([d]) => { c.textures += 1; if (/depth/.test(d.format)) c.depth += 1; });
      count(Card, 'createBuffer', () => { c.buffers += 1; });
      count(Card, 'createRenderPipeline', () => { c.pipelines += 1; });
      count(Card, 'createRenderPipelineAsync', () => { c.pipelines += 1; });
      const DEPTH = new Set([0x81a5, 0x81a6, 0x8cac, 0x88f0, 0x8cad, 0x1902, 0x84f9]); // DEPTH_COMPONENT16/24/32F, DEPTH24_STENCIL8, DEPTH32F_STENCIL8, DEPTH_COMPONENT, DEPTH_STENCIL
      const GL = window.WebGL2RenderingContext?.prototype, depth = (at) => (args) => { if (DEPTH.has(args[at])) c.depth += 1; };
      count(GL, 'createTexture', () => { c.textures += 1; });
      count(GL, 'createBuffer', () => { c.buffers += 1; });
      count(GL, 'linkProgram', () => { c.pipelines += 1; });
      count(GL, 'texStorage2D', depth(2));
      count(GL, 'texImage2D', depth(2));
      count(GL, 'renderbufferStorage', depth(1));
    });
    await bootDev(page);
    await startPlayActive(page);

    // `frames`: R3F frames DRAWN (FrameCap's DEV hook), null if the hook is not registered. `manaChanges`: every mana
    // change the store has published since the window opened — the writes below plus any regeneration tick.
    const snap = () => page.evaluate(() => ({
      ...window.__made,
      mana: window.useGameStore.getState().mana,
      tier: window.useGameStore.getState().qualityTier,
      frames: window.__craftyTest.call('readFrameloop')?.frames ?? null,
      manaChanges: window.__manaChanges ?? 0,
    }));
    const boot = await snap();
    expect(Math.min(boot.textures, boot.depth), `the wrap is not live — the boot allocated nothing: ${JSON.stringify(boot)}`).toBeGreaterThan(0);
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
    // A chain has several depth textures of its own. The ceiling leaves room for one legitimate rebuild, a tier step by the governor, and none
    // for a rebuild per re-render.
    expect(d.depth, `idle play made ${d.depth} DEPTH textures across ${TRIGGERS} drawn mana re-renders — the post-processing chain is being rebuilt: ${where}`).toBeLessThanOrEqual(4);

    await test.step(`${CASTS} casts and the chests around them`, () => castsAndChests(page));
  });
});
