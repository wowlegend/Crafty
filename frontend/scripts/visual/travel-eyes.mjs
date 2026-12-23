#!/usr/bin/env node
/**
 * travel-eyes.mjs: fly the kite on a machine with no GPU and photograph it (local-eyes.mjs's browser). The body is put
 * in the air over a place, Space opens the kite, and each step looks somewhere for some drawn frames and takes a shot.
 *
 * Needs a build: `npx vite build --outDir <dir>`.
 * Usage: node scripts/visual/travel-eyes.mjs --build-dir <dir> [--renderer webgpu|webgl] [--out <dir>] [--size 960x540]
 *          [--at x,up,z] [--heading 90] [--cycle 0.25] [--seed N] [--steps "0:6,-25:8,20:6,0/40:6"] [--query "&x=1"]
 *   --via x,z stands there first, for a place past the land loaded at the start.
 *   --dice N makes every roll N (0 to 1).
 *   --found owns only what is found on the way (no `?travel=1`).
 *   --hud also saves the page's own layer, see-through, beside each picture (NAME.hud, a PNG).
 *   --film also saves the steps as a clip's pictures (film-0000.png and on), one to every three frames drawn, and `frames`
 *   then counts those: 36 fps makes 12 a second.
 *   --touch is a phone held sideways.
 *   --fps N gives each drawn frame 1/N s of the game's time, however long it took to draw (20 unless asked).
 *   a step is pitch[/turn]:frames[:key], in degrees; the key is tapped first (KeyQ throws the hook), or kept down when it
 *   ends in `!`; `KeyG@Now` waits for that word on the screen first. `up` is metres over the ground at (x, z); --walk stays on the ground with no kite.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serveVite, probePort } from './_serve.mjs';
import { initArgs, initScript, clearHostiles, holdActive, info, restingBody, setCycle } from './_lookbookPage.mjs';
import * as eyes from './local-eyes.mjs';

const PORT = probePort(import.meta.url);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const frames = (page, n) => page.evaluate((k) => new Promise((done) => {
  const tick = () => { if (k-- <= 0) done(); else requestAnimationFrame(tick); };
  tick();
}), n);

async function main() {
  const renderer = arg('--renderer', 'webgpu');
  const out = resolve(arg('--out', '/tmp/crafty-travel'));
  const [width, height] = arg('--size', '960x540').split('x').map(Number);
  const [x, up, z] = arg('--at', '30,45,30').split(',').map(Number);
  let heading = Number(arg('--heading', '90'));
  mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
  const server = serveVite(PORT, { preview: true, outDir: resolve(arg('--build-dir', 'build')) });
  let browser = null;
  const errors = new Map();
  try {
    await server.waitReady();
    const bin = eyes.localChromium();
    const lvp = eyes.llvmpipeChromium?.(bin); // PR #171's faster driver, where it is there
    browser = await chromium.launch(eyes.softwareLaunch(lvp ?? bin, renderer, lvp ? 'llvmpipe' : undefined));
    const page = await browser.newPage({ viewport: { width, height }, ...(process.argv.includes('--touch') ? { hasTouch: true, isMobile: true } : {}) });
    page.on('pageerror', (e) => { const k = String(e.message).slice(0, 200); errors.set(k, (errors.get(k) ?? 0) + 1); });
    page.on('console', (m) => { if (m.type() === 'error') { const k = m.text().slice(0, 200); errors.set(k, (errors.get(k) ?? 0) + 1); } });
    // On the faster driver a page screenshot leaves the WebGPU canvas out, so the canvas is read back itself.
    const grab = lvp && renderer === 'webgpu' ? await import('./_grab.mjs').catch(() => null) : null;
    if (grab) await page.addInitScript(grab.grabInit);
    await page.addInitScript(() => {
      // The page's clock and its frames' stamps, stepped by hand once __frameMs is set: a frame that takes this machine
      // two seconds to draw is otherwise two seconds of flight.
      const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window);
      let at = null, last = 0;
      performance.now = () => at ?? real();
      window.requestAnimationFrame = (f) => raf((stamp) => {
        if (window.__frameMs && stamp !== last) { at = (at ?? real()) + window.__frameMs; last = stamp; }
        f(at ?? stamp);
      });
    });
    await page.addInitScript(initScript, initArgs());
    await page.goto(`${server.url}/?lookbook=1${process.argv.includes('--found') ? '' : '&travel=1'}&renderer=${renderer}&seed=${arg('--seed', '12345')}${arg('--query', '')}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__craftyLookbook, null, { timeout: 30000 });
    await page.evaluate((t) => window.__craftyLookbook.pinTier(t), arg('--tier', 'med'));
    await page.waitForFunction(() => window.__craftyLookbook.info().worldBuilt, null, { timeout: 90000, polling: 500 });
    if (!(await holdActive(page)).held) throw new Error('the input gate never held live');
    await restingBody(page);
    say('standing in the world');
    await setCycle(page, Number(arg('--cycle', '0.25')));
    const y = await page.evaluate(([gx, gz]) => window.__craftyLookbook.groundAt({ x: gx, z: gz }), [x, z]);
    const ground = typeof y === 'number' ? y : y?.y ?? 50;
    await page.evaluate((s) => { window.__frameMs = s; }, 1000 / Number(arg('--fps', '20')));
    if (arg('--via', '')) { // on the way to somewhere past the land that is loaded: stand here until more of it is
      const [vx, vz] = arg('--via', '').split(',').map(Number);
      await page.evaluate(([gx, gz]) => { const l = window.__craftyLookbook, g = l.groundAt({ x: gx, z: gz }); l.stand({ position: [gx, (g?.y ?? g) + 1.2, gz] }); }, [vx, vz]);
      await page.waitForTimeout(6000);
      await frames(page, 4);
    }
    await page.evaluate(([p, h]) => { const l = window.__craftyLookbook; l.stand({ position: p }); l.look({ heading: h, pitch: 0 }); }, [[x, ground + up, z], heading]);
    await frames(page, 6); // past the coyote time, in which a press is still the old ground's jump
    // The dice, held at one face: what a cast brings up, and when, is then the same every time.
    if (arg('--dice', '')) await page.evaluate((v) => { Math.random = () => v; }, Number(arg('--dice', '')));
    if (!process.argv.includes('--walk')) {
      await page.keyboard.down('Space');
      await frames(page, 2);
      await page.keyboard.up('Space');
    }
    let n = 0, shot = 0;
    for (const step of arg('--steps', '0:6,-25:8,20:6,0/40:5').split(',')) {
      const [look, count, keyAt] = step.split(':');
      const [key, cue] = (keyAt ?? '').split('@');
      for (let i = 0; cue && i < 90 && !(await page.evaluate((t) => document.body.innerText.includes(t), cue)); i++) await frames(page, 1);
      const [pitch, turn = '0'] = look.split('/');
      heading += Number(turn);
      await page.evaluate(([h, p]) => window.__craftyLookbook.look({ heading: h, pitch: p }), [heading, Number(pitch)]);
      if (key) {
        await frames(page, 1);
        await page.keyboard.down(key.replace('!', ''));
        if (!key.endsWith('!')) { await frames(page, 1); await page.keyboard.up(key); }
      }
      if (process.argv.includes('--film') && grab) {
        for (let i = 0; i < Number(count); i++) { // a grab draws three frames itself
          writeFileSync(join(out, `film-${String(shot++).padStart(4, '0')}.png`), Buffer.from((await page.evaluate(() => window.__grab())).split(',')[1], 'base64'));
        }
      } else await frames(page, Number(count));
      await clearHostiles(page);
      const name = `${String(n++).padStart(2, '0')}-pitch${pitch}-turn${turn}.png`;
      if (grab) writeFileSync(join(out, name), Buffer.from((await page.evaluate(() => window.__grab())).split(',')[1], 'base64'));
      else await page.screenshot({ path: join(out, name), timeout: 60000 });
      if (process.argv.includes('--hud')) { // the words over it, on their own: the canvas is not in a page picture here
        const hide = await page.addStyleTag({ content: 'canvas{visibility:hidden!important} html,body,#root{background:transparent!important}' });
        await page.screenshot({ path: join(out, name.replace('.png', '.hud')), type: 'png', omitBackground: true, timeout: 60000 });
        await hide.evaluate((el) => el.remove());
      }
      const i = await info(page);
      say(`${name} body ${JSON.stringify(i.body ?? i.position ?? i.player ?? null)}`);
    }
  } finally {
    const words = await browser?.contexts()[0]?.pages()[0]?.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => '');
    if (process.argv.includes('--words')) say(`on screen: ${words?.replace(/\n+/g, ' | ')}`);
    for (const [text, k] of errors) say(`page error x${k}: ${text}`);
    await server.shutdown(browser);
  }
}
main().then(() => process.exit(0), (e) => { console.error(`travel-eyes: ${e.message}`); process.exit(3); });
