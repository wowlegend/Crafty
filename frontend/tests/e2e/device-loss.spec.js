import { test, expect } from './_fixtures.js';
import { bootDev, startPlay } from './_boot.js';

// A LOST WEBGPU DEVICE GETS THE SAME WAY BACK AS A LOST WEBGL CONTEXT. Under a real WebGPU device three r187 hears the
// loss only through device.lost, which it passes to renderer.onDeviceLost; no canvas event fires, so the canvas
// listener context-loss.spec.js drives never hears it, and the game froze with no panel. GameScene now wraps that
// handler (render/glDiagnostics.js watchDeviceLoss); tests/gates/gamescene-diagnostics-wiring-gates pins the wiring on a
// stub. This drives the real app: the WebGPURenderer three built, its own onDeviceLost called the way its backend calls
// it (the DEV `loseWebGPUDevice` hook: a page has no way to lose its own device), and the panel read off the page.
// CI's Chromium has no GPU, so the renderer here draws on its WebGL 2 backend; what is driven is the handler, which is
// the same on either backend.
//
// Mutation-Proof: NOT RUN LOCALLY (no browser here; CI runs the e2e). Intended, via scripts/dev/mutate-e2e.sh:
//   D1 watchDeviceLoss(...) deleted from GameScene's onCreated -> RED expected: "no panel after the device was lost"
//   D2 watchDeviceLoss's api filter inverted (counts only 'WebGL') -> the same
//   D0 identity (a comment edit in glDiagnostics.js) -> must SURVIVE
test('under WebGPU, a lost device shows the context-loss panel with its way back', async ({ page }) => {
  test.setTimeout(300000);
  await bootDev(page, { path: '/?renderer=webgpu' });
  // The hooks are registered when the Canvas is created, which waits on the renderer's async init.
  const readRenderer = () => page.evaluate(() => window.__craftyTest.call('readRenderer') ?? null);
  await expect.poll(readRenderer, { message: 'SETUP: the Canvas was never created (no renderer tracked in 60 s)', timeout: 60000 }).not.toBeNull();
  expect((await readRenderer()).backend, 'SETUP: the game drew with its WebGLRenderer, not the WebGPU one').toMatch(/^WebGPU/);
  await startPlay(page);
  await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 120000 })
    .catch((e) => { throw new Error(`SETUP: the spawn chunk never loaded under the WebGPU renderer — ${e.message}`); });

  const panel = page.getByTestId('context-loss-panel');
  await expect(panel, 'SETUP: the panel is up before any loss').toHaveCount(0);
  expect(await page.evaluate(() => window.__craftyTest.call('loseWebGPUDevice')), 'SETUP: the device-loss hook is not there').toBe(true);

  await expect(panel, 'no panel after the device was lost: the game froze with no way back').toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('context-loss-resume'), 'the panel came up without its way back').toBeVisible();
  expect(await page.evaluate(() => window.useGameStore.getState().isWebGLContextLost), 'the loss never reached the store').toBe(true);
});
