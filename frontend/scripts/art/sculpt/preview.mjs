// See the cast without a GPU: draws sculpted GLBs in the game's own toon material, rim and ink, in software Chromium.
//   node scripts/art/sculpt/preview.mjs out.png [--night] [--far] [--h 420] [--w 300] [--dist 3.4] [--look y] a.glb[@clip:t[:yaw]][,...] ...
// Each argument is one row, each comma-separated entry one cell; `a.glb` alone draws four sides. Needs a Chromium:
// CHROMIUM=/path, or the npm package @sparticuz/chromium in CHROMIUM_PKG's folder (cloud sessions, no Playwright host).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '../../..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const flag = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true; };
const night = flag('night'); const noInk = flag('no-ink'); const wire = flag('wire'); const far = flag('far');
const H = +opt('h', 420), W = +opt('w', 300), DIST = +opt('dist', 4.2), LOOK = +opt('look', 0.3), PITCH = +opt('pitch', 6), FOV = +opt('fov', 32);
const [out, ...rows] = argv;
const cells = rows.map((r) => r.split(',').flatMap((e) => {
  const [file, pose = ''] = e.split('@');
  const [clip = '', t = '0', yaw = '30'] = pose.split(':');
  const f = file || r.split(',')[0].split('@')[0];
  if (!pose) return [0, 35, 90, 180].map((y) => ({ file: f, clip: 'idle', t: 0, yaw: y }));
  return [{ file: f, clip, t: +t, yaw: +yaw }];
}));
const files = [...new Set(cells.flat().map((c) => c.file))];
const data = Object.fromEntries(files.map((f) => [f, readFileSync(f).toString('base64')]));
const pkg = process.env.CHROMIUM_PKG || '/tmp/pv';
const preq = createRequire(path.join(pkg, 'x.js'));
const esbuild = preq('esbuild');
const bundle = await esbuild.build({ entryPoints: [path.join(here, 'previewPage.js')], bundle: true, write: false, format: 'iife', nodePaths: [path.join(app, 'node_modules'), path.join(pkg, 'node_modules')], loader: { '.jsx': 'jsx' }, logLevel: 'error' });
const puppeteer = preq('puppeteer-core');
let exe = process.env.CHROMIUM; let args = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
if (!exe) { const m = await import(preq.resolve('@sparticuz/chromium')); const c = m.default; exe = await c.executablePath(); }
const browser = await puppeteer.launch({ executablePath: exe, args, headless: 'shell' });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const url = await page.evaluate((a) => globalThis.drawSheet(a), { data, cells, H, W, DIST, LOOK, PITCH, FOV, night, noInk, wire, far });
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
} finally { await browser.close(); }
