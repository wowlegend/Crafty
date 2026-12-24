import { test, expect } from './_fixtures.js';
import { PNG } from 'pngjs';
import { bootDev, holdOffMonsters, startPlayActive } from './_boot.js';

// THE GAME COMES UP: the page boots, the world is built and drawn (not a blank canvas), the player's hands are in the
// picture, and nothing throws of the kinds this game has shipped: a render-tree hook, an undefined symbol, a shader that
// does not link. Every landing waits for it (ci.yml).
test('boots, renders a non-blank canvas, and enters play with no runtime errors', async ({ page, e2eDprCap }) => {
  test.setTimeout(240000);
  // One script is lost on the way, as when a phone changes network: the hands below still come (vite.config.js askAgain).
  let lost = 0;
  await page.route(/\/assets\/handModel-[^/]*\.js$/, (route) => { lost += 1; return lost === 1 ? route.abort() : route.continue(); });
  await holdOffMonsters(page);
  const errors = await bootDev(page, { withErrors: true });
  await startPlayActive(page);
  // The player's hands arrive after the world does, and a pass of their own draws them right after it: without either the
  // player fights with nothing on the screen.
  await page.waitForFunction(() => {
    let n = -1;
    window.__craftyTest.call('viewmodel')?.hands.traverse(() => { n += 1; });
    return n > 0;
  }, null, { timeout: 90000, polling: 250 }).catch((e) => { throw new Error(`no hand was ever mounted in front of the camera: ${e.message}`); });
  expect(lost, 'SETUP: the hands\' script was never asked for').toBeGreaterThan(1);
  const passes = await page.evaluate(() => window.__craftyTest.call('readPostFx')?.passes ?? null);
  if (passes) expect(passes[1], `the hands are not drawn right after the world: ${passes.join(', ')}`).toBe('ViewmodelPass'); // null under WebGPU: one pass draws both
  // The hero draws a blow back, lets it go and rolls, once. What throws in a move throws in every frame of it, and nothing else that a landing
  // waits for makes a move: on 24 December a roll that threw was live for twenty minutes.
  const did = await page.evaluate(async () => {
    const seen = [], read = () => window.__craftyTest.call('readFight'), press = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    const until = async (ok) => {
      for (const end = performance.now() + 40000; performance.now() < end; await new Promise((r) => requestAnimationFrame(r))) {
        const f = read();
        if (f?.move && f.move !== seen.at(-1)) seen.push(f.move);
        if (f && ok(f)) return;
      }
      throw new Error(`the hero is stuck: ${JSON.stringify({ f: read(), seen })}`);
    };
    const mouse = (type) => window.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true, cancelable: true }));
    await until((f) => f.ready && !f.move);
    mouse('mousedown'); await until((f) => f.move === 'charge'); mouse('mouseup');
    await until((f) => f.move && f.move !== 'charge'); await until((f) => !f.move);
    press('keydown', 'ShiftLeft'); await until((f) => f.move?.startsWith('dodge')); press('keyup', 'ShiftLeft');
    await until((f) => !f.move);
    return seen;
  });
  expect(did.length, `it moved: ${did.join(', ')}`).toBeGreaterThan(2);

  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible();

  // Non-blank check: decode an element screenshot and assert real tonal range.
  // A dead WebGL context yields a uniform (white/black) frame -> range ~0.
  const png = PNG.sync.read(await canvas.screenshot());
  let min = 255;
  let max = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const l = (png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3;
    if (l < min) min = l;
    if (l > max) max = l;
  }
  expect(max - min, 'canvas appears blank — WebGL is not rendering').toBeGreaterThan(20);

  // THE SUITE'S PIXEL-RATIO CAP REACHED THIS CANVAS (src/devtest/e2eDpr.js, set by tests/e2e/_fixtures.js). Every spec
  // that does not opt out draws at the cap; without this check a canvas that stopped applying it (a merge dropping the
  // e2eDpr wrapper from GameScene's dpr) would show only as a slower suite. Its uncapped ratio here is 1
  // (deviceScaleFactor 1), so the expected one is min(1, cap). Read off the element: drawing buffer over CSS box.
  const box = await canvas.evaluate((c) => ({ w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }));
  const want = Math.min(1, e2eDprCap ?? Infinity);
  expect(box.cw, `SETUP: the canvas has no CSS width: ${JSON.stringify(box)}`).toBeGreaterThan(0);
  expect(box.w / box.cw, `the canvas draws ${box.w}x${box.h} in a ${box.cw}x${box.ch} box — not at the suite's cap ${e2eDprCap}`).toBeCloseTo(want, 2);

  // crash/throw classes only — pointer-lock rejection + benign warnings are ignored
  const fatal = errors.filter((e) =>
    /TypeError|is not a function|is not defined|Rendered (more|fewer) hooks|Maximum update depth|setTranslation|Cannot read prop/.test(e)
  );
  expect(fatal, `runtime errors during boot+play:\n${errors.join('\n') || '(none)'}`).toEqual([]);
  // A program that does not link draws nothing, and three only logs it: fogged ground, mobs or sprites would be missing.
  expect(errors.filter((e) => /Shader Error/.test(e)), 'a shader failed to compile').toEqual([]);
});
