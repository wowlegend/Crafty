// Pictures of the ship on a teal sea, with the game's own daylight and tone curve, without a GPU (a few seconds a run).
//   node scripts/art/ship/sheet.mjs out.png [--shots helm,front,side] [--size 1100x700] [--time 0.25] [--renderer webgl]
//        [--look '{"side":0.6}'] [--cols 2] [--eye x,y,z --at x,y,z --fov 40]
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { localChromium, llvmpipeChromium, softwareLaunch } from '../../visual/local-eyes.mjs';

const app = resolve(import.meta.dirname, '../../..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const [w, h] = opt('size', '1100x700').split('x').map(Number);
const o = { w, h, shots: opt('shots', 'helm,front,side,stern').split(','), time: +opt('time', 0.25), look: JSON.parse(opt('look', '{}')), cols: +opt('cols', 2), eye: opt('eye', ''), at: opt('at', '0,4,0'), fov: +opt('fov', 0), t: +opt('t', 3.2), renderer: opt('renderer', 'webgl') };
const [out] = argv;
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.json': 'application/json' };
const three = o.renderer === 'webgpu' ? 'three.webgpu.js' : 'three.module.js';
const page0 = `<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/${three}","three/webgpu":"/node_modules/three/build/three.webgpu.js","three/tsl":"/node_modules/three/build/three.tsl.js","three/":"/node_modules/three/","postprocessing":"/node_modules/postprocessing/build/index.js"}}</script>
<script type="module">import { draw } from '/scripts/art/ship/sheetPage.js'; window.draw = draw; window.ready = true;</script>`;
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.setHeader('content-type', 'text/html'); res.end(page0); return; }
  const f = join(app, p);
  if (!existsSync(f)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream');
  res.end(readFileSync(f));
}).listen(0);
const bin = localChromium(), lvp = llvmpipeChromium(bin);
const browser = await chromium.launch(softwareLaunch(lvp ?? bin, o.renderer, lvp ? 'llvmpipe' : 'swiftshader'));
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('page:', m.text().slice(0, 600)); });
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.ready, null, { timeout: 15000 });
  const url = await page.evaluate((a) => window.draw(a), o);
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
} finally { await browser.close(); server.close(); }
