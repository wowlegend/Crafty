import { test, expect } from './_fixtures.js';

// THE SPEED TEST PLAYS ITSELF THROUGH, AND LEAVES THE PLAYER'S SAVES ALONE (src/speedTest/). It hangs on a walk, a fight and
// a night played by script through the game's real doors, on the frames being held and stepped by hand, and on both page
// storages being stood in for: any of these can stop working with the game itself in order.
test('?speed plays every scene, gives numbers for each, and no save is touched', async ({ page, context }) => {
  test.setTimeout(420000);
  const wrong = [], broke = [];
  page.on('pageerror', (e) => broke.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text().slice(0, 300)); });
  await page.goto('/?speed=quick&renderer=webgpu', { waitUntil: 'commit' }); // what a phone draws with; without a card three draws it with WebGL
  const kept = async () => (await context.storageState()).origins.flatMap((o) => o.localStorage).filter((e) => e.name !== 'crafty_speed');
  const before = await kept();
  await page.waitForFunction(() => window.__craftySpeed?.done, null, { timeout: 400000, polling: 500 });
  const { result } = await page.evaluate(() => window.__craftySpeed);
  expect(result?.stoppedAt, `stopped; what went wrong: ${[...broke, ...wrong].slice(0, 4).join(' | ') || 'nothing said'}`).toBeUndefined();
  expect(result.scenes.map((s) => s.id)).toEqual(['walk', 'fight', 'night', 'again']);
  for (const s of result.scenes) {
    expect(s.fps, s.id).toBeGreaterThan(0);
    expect(s.script, s.id).toBeGreaterThan(0);
  }
  // A quick test sends three frames more and asks what they cost, and on this machine's shared chip that can drown in what others
  // draw: each scene has its number, and not all of them are nothing.
  if (/^WebGPU(?! renderer)/.test(result.api)) {
    const chip = result.scenes.map((s) => s.card);
    expect(chip.every(Number.isFinite), `the graphics chip was timed in every scene: ${chip}`).toBe(true);
    expect(Math.max(...chip), `the graphics chip: ${chip}`).toBeGreaterThan(0);
  }
  expect(result.noCard).toBe(null);
  await expect(page.getByTestId('speed-copy')).toBeInViewport();
  expect(await kept()).toEqual(before);
  expect(broke).toEqual([]);
  expect(wrong.filter((m) => /GPUValidation|while destroyed/.test(m)), 'frames that the graphics chip refused').toEqual([]);
});
