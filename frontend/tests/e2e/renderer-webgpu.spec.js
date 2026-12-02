import { test, expect } from './_fixtures.js';
import { PNG } from 'pngjs';
import { bootDev, startPlay } from './_boot.js';

// THE WEBGPU PLAN'S STEP 1 (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md): with `?renderer=webgpu` the
// Canvas is drawn by three's WebGPURenderer, built by render/webgpuRenderer.js's async factory. CI's Chromium has no
// GPU, so the renderer runs on its own WebGL 2 backend there: the path a browser without WebGPU takes. This holds the
// first question the plan asks of step 1: does the game come up, play, and draw with an async renderer?
//
// A ShaderMaterial or onBeforeCompile material is not drawn as on WebGL until step 2, and three logs an error for
// each one, so only the crash classes count as failures here (the list smoke.spec.js uses).
test('?renderer=webgpu: three’s WebGPURenderer draws the world, play starts and frames advance, with no crash', async ({ page }) => {
  test.setTimeout(240000);
  const errors = await bootDev(page, { withErrors: true, path: '/?renderer=webgpu' });
  // The hook is registered when the Canvas is created, which waits on the renderer's async init.
  const readRenderer = () => page.evaluate(() => window.__craftyTest.call('readRenderer') ?? null);
  await expect.poll(readRenderer, { message: 'SETUP: the Canvas was never created (no renderer tracked in 60 s)', timeout: 60000 }).not.toBeNull();
  const renderer = await readRenderer();
  console.log(`[renderer-webgpu] renderer: ${JSON.stringify(renderer)}`);
  expect(renderer.backend, 'the flag did not reach the Canvas: the game drew with its WebGLRenderer').toMatch(/^WebGPU/);
  // R3F's first configure writes ACESFilmic over the renderer's tone mapping; onCreated sets Neutral after it.
  expect(renderer.neutralToneMapping, 'the world is not tone mapped with Neutral under the WebGPU renderer').toBe(true);
  // Step 2's first file: the chunks draw with the terrain's node material (world/terrainNodeMaterial.js), which the
  // factory installs before the Canvas mounts, not the classic one whose shader patch this renderer drops.
  expect(renderer.terrainMaterial, 'the chunks draw with the classic terrain material under the WebGPU renderer').toBe('terrain (node)');

  await startPlay(page);
  await page.waitForFunction(() => window.useGameStore.getState().isSpawnChunkLoaded === true, null, { timeout: 90000 })
    .catch((e) => { throw new Error(`SETUP: the spawn chunk never loaded under the WebGPU renderer — ${e.message}`); });

  // Frames advance: the frame cap's counter (render/FrameCap.jsx) counts the renders R3F makes.
  const frames = () => page.evaluate(() => window.__craftyTest.call('readFrameloop')?.frames ?? null);
  const f0 = await frames();
  expect(f0, 'SETUP: the frame counter hook is not there').not.toBeNull();
  // The rate is logged either way: on CI's software renderer this path compiles every node material on its first
  // frames, and how slowly it draws there is the measure steps 2 and 3 are judged against.
  const t0 = Date.now();
  try {
    await expect.poll(frames, { message: 'no frame was drawn in 20 s under the WebGPU renderer', timeout: 20000 }).toBeGreaterThan(f0 + 10);
  } finally {
    const f1 = await frames().catch(() => null);
    console.log(`[renderer-webgpu] frames after spawn: ${f0} -> ${f1} in ${Date.now() - t0} ms`);
  }

  // The canvas is not blank: real tonal range in a screenshot of three's canvas alone. The HUD (hotbar, crosshair,
  // the minimap's 2D canvas) is drawn over it during play and would give a black world tonal range, so every element
  // but three's canvas (three marks it with data-engine) is hidden for the shot.
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas[data-engine] { visibility: visible !important; }' });
  const png = PNG.sync.read(await page.locator('canvas[data-engine]').screenshot());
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
});
