import { test, expect } from './_fixtures.js';
import { PNG } from 'pngjs';
import { bootDev, startPlay } from './_boot.js';

// THE GAME UNDER THREE'S WebGPURenderer, WHICH MOST PLAYERS' BROWSERS GET: it comes up, plays and draws, and a lost device
// has a way back. `?renderer=webgpu` picks it (render/webgpuRenderer.js); where the machine has no GPU it runs on its own
// WebGL 2 backend, the path of a browser without WebGPU.
test('?renderer=webgpu: three’s WebGPURenderer draws the world, play starts and frames advance, with no crash, and a lost device shows the way back', async ({ page }) => {
  test.setTimeout(240000);
  const errors = await bootDev(page, { withErrors: true, path: '/?renderer=webgpu' });
  // The hook is registered when the Canvas is created, which waits on the renderer's async init.
  const readRenderer = () => page.evaluate(() => window.__craftyTest.call('readRenderer') ?? null);
  await expect.poll(readRenderer, { message: 'SETUP: the Canvas was never created (no renderer tracked in 60 s)', timeout: 60000 }).not.toBeNull();
  const renderer = await readRenderer();
  console.log(`[renderer-webgpu] renderer: ${JSON.stringify(renderer)}`);
  expect(renderer.backend, 'the flag did not reach the Canvas: the game drew with its WebGLRenderer').toMatch(/^WebGPU/);
  // Step 2's first file: the chunks draw with the terrain's node material (world/terrainNodeMaterial.js), which the
  // factory installs before the Canvas mounts, not the classic one whose shader patch this renderer drops.
  expect(renderer.terrainMaterial, 'the chunks draw with the classic terrain material under the WebGPU renderer').toBe('terrain (node)');

  await startPlay(page);
  await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 90000 })
    .catch((e) => { throw new Error(`SETUP: the spawn chunk never loaded under the WebGPU renderer — ${e.message}`); });

  // Frames advance: the frame cap's counter (render/FrameCap.jsx) counts the renders R3F makes.
  const frames = () => page.evaluate(() => window.__craftyTest.call('readFrameloop')?.frames ?? null);
  const f0 = await frames();
  expect(f0, 'SETUP: the frame counter hook is not there').not.toBeNull();
  // The rate is logged either way: on CI's software renderer this path compiles every node material on its first
  // frames, and how slowly it draws there is the measure steps 2 and 3 are judged against.
  //
  // COUNTED AGAINST THE PAGE'S OWN FRAMES, NOT ONLY THE CLOCK. The cap's loop renders on the page's animation frames,
  // and on a slow WebGPU runner those came a second apart: 16 renders in 17.8 s, short of the 10 asked for in 20 s
  // (main's WebGPU run 48202035922, shard 7/8), while the renderer was drawing on every frame it was given. So the wait
  // gives up after 20 s AND 40 animation frames of the page: a renderer that stopped drawing still fails it, because the
  // page's frames run on without it.
  const advance = await page.evaluate(async ({ f0, ms, pageFrames }) => {
    const read = () => window.__craftyTest.call('readFrameloop')?.frames ?? null;
    const t0 = performance.now();
    let n = 0, f = read();
    while (!(f > f0 + 10) && (n < pageFrames || performance.now() - t0 < ms)) {
      await new Promise((r) => requestAnimationFrame(r));
      n++;
      f = read();
    }
    return { f0, f1: f, pageFrames: n, ms: Math.round(performance.now() - t0) };
  }, { f0, ms: 20000, pageFrames: 40 });
  console.log(`[renderer-webgpu] frames after spawn: ${advance.f0} -> ${advance.f1} in ${advance.ms} ms over ${advance.pageFrames} page frames`);
  expect(advance.f1, `fewer than 10 frames were drawn under the WebGPU renderer in 20 s and 40 page frames: ${JSON.stringify(advance)}`).toBeGreaterThan(f0 + 10);

  // The canvas is not blank: real tonal range in a screenshot of three's canvas alone. The HUD (hotbar, crosshair,
  // the minimap's 2D canvas) is drawn over it during play and would give a black world tonal range, so every element
  // but three's canvas (three marks it with data-engine) is hidden for the shot.
  const onlyCanvas = await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas[data-engine] { visibility: visible !important; }' });
  const png = PNG.sync.read(await page.locator('canvas[data-engine]').screenshot());
  await onlyCanvas.evaluate((el) => el.remove());
  let min = 255;
  let max = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const l = (png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3;
    if (l < min) min = l;
    if (l > max) max = l;
  }
  expect(max - min, 'the WebGPU renderer drew a blank canvas').toBeGreaterThan(20);

  const fatal = errors.filter((e) =>
    /TypeError|is not a function|is not defined|Rendered (more|fewer) hooks|Maximum update depth|setTranslation|Cannot read prop/.test(e)
  );
  expect(fatal, `runtime errors under the WebGPU renderer:\n${errors.join('\n') || '(none)'}`).toEqual([]);
  // A node program that fails to compile or link (three's WebGL 2 backend logs "WebGLProgram: Shader Error") draws
  // nothing: the terrain's would leave the world without ground.
  const shaderErrors = errors.filter((e) => /Shader Error/.test(e));
  expect(shaderErrors, `a node program failed to compile under the WebGPU renderer:\n${shaderErrors.join('\n')}`).toEqual([]);

  // A LOST DEVICE COMES BACK BY ITSELF (game/contextRecovery.ts onDeviceLost), and where there is none to be had (three's
  // WebGL 2 backend) the panel is the way back. No canvas event tells of a lost device: without GameScene's own handler the
  // game froze with no panel.
  const panel = page.getByTestId('context-loss-panel');
  await expect(panel, 'SETUP: the panel is up before any loss').toHaveCount(0);
  const { backend } = await page.evaluate(() => window.__craftyTest.call('readRenderer'));
  expect(await page.evaluate(() => window.__craftyTest.call('loseWebGPUDevice')), 'SETUP: the device-loss hook is not there').toBe(true);
  if (/^WebGPU(?! renderer)/.test(backend)) {
    await expect(page.getByTestId('graphics-returning'), 'nothing said the picture was on its way back').toBeVisible({ timeout: 15000 });
    await page.waitForFunction(() => !window.useGameStore.getState().isWebGLContextLost, null, { timeout: 60000 });
    await expect(panel, 'the game came back and the panel is up').toHaveCount(0);
    return;
  }
  await expect(panel, 'no panel after the device was lost: the game froze with no way back').toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('context-loss-resume'), 'the panel came up without its way back').toBeVisible();
});
