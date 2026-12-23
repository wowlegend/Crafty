#!/usr/bin/env node
/**
 * media-art.mjs: photographs the interface's own pieces for the README (readme.tsx), see-through, at three pictures to the pixel.
 *
 *   node scripts/visual/media-art.mjs --part mark --out dir [--query "&w=560"] [--frames 192 --fps 24]
 *
 * Writes dir/0000.png and on. What moves in them is the page's own CSS, put at each frame's moment.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { probePort, serveVite } from './_serve.mjs';
import { localChromium, softwareLaunch } from './local-eyes.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', '/tmp/crafty-art')), fps = Number(arg('fps', 24));
const server = serveVite(probePort(import.meta.url));
let browser = null, code = 0;
try {
  mkdirSync(out, { recursive: true });
  await server.waitReady();
  browser = await chromium.launch(process.platform === 'darwin' ? {} : softwareLaunch(localChromium(), 'webgl', 'swiftshader'));
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: Number(arg('scale', 2)) });
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(`${server.url}/scripts/visual/readme.html?part=${arg('part', 'mark')}${arg('query', '')}`);
  await page.waitForSelector('#part > *');
  // The npm browser (local-eyes.mjs) fails a face that comes over the network and takes the same one handed to it.
  for (const [family, file] of [['Grenze', 'grenze-600'], ['Alegreya Sans', 'alegreya-sans-500']]) {
    await page.evaluate(async ([f, data]) => {
      for (const face of [...document.fonts]) if (face.family.replaceAll('"', '') === f) document.fonts.delete(face);
      document.fonts.add(await new FontFace(f, `url(data:font/woff2;base64,${data})`, { weight: '100 900' }).load());
    }, [family, readFileSync(join(APP, `public/fonts/${file}.woff2`)).toString('base64')]);
  }
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  const part = page.locator('#part');
  for (let k = 0; k < Number(arg('frames', 1)); k++) {
    // Six seconds in, so every spark is somewhere on its way.
    await page.evaluate((t) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; } }, 6000 + (k * 1000) / fps);
    await part.screenshot({ path: join(out, `${String(k).padStart(4, '0')}.png`), omitBackground: true });
  }
} catch (e) { code = 1; console.error(e); } finally { await server.shutdown(browser); }
process.exit(code);
