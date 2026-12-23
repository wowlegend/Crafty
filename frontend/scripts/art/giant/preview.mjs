// See the giant without the game or a GPU: loads src/missions/giant/body.ts as the game does, stands it on a beach in the
// game's own daylight and tone curve, and shoots it from where a player stands.
//   node scripts/art/giant/preview.mjs <out dir> [--views hero,side,...] [--size 1280x720] [--time 0.25] [--renderer webgl|webgpu] [--tier 0] [--state broken]
// The views and their names are in previewPage.js. Runs on Node 24 (it strips the types itself); CRAFTY_LIBRARY as for build.py.
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { grabInit } from '../../visual/_grab.mjs';
import { llvmpipeChromium, localChromium, softwareLaunch } from '../../visual/local-eyes.mjs';

const app = resolve(import.meta.dirname, '../../..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const o = { views: opt('views', 'hero').split(','), time: +opt('time', 0.25), renderer: opt('renderer', 'webgl'), tier: +opt('tier', 0), state: opt('state', ''), w, h };
const [out = '/tmp/giant'] = argv;
mkdirSync(out, { recursive: true });
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };
const page0 = `<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/webgpu":"/node_modules/three/build/three.webgpu.js","three/tsl":"/node_modules/three/build/three.tsl.js","three/":"/node_modules/three/","postprocessing":"/node_modules/postprocessing/build/index.js","meshoptimizer/decoder":"/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js"}}</script>
<script type="module">import { start } from '/scripts/art/giant/previewPage.js'; window.start = start; window.ready = true;</script>`;
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
  if (p === '/') { res.setHeader('content-type', 'text/html'); res.end(page0); return; }
  const f = p.startsWith('/lib/') ? join(process.env.CRAFTY_LIBRARY ?? '', p.slice(5)) : join(app, p);
  if (!existsSync(f)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', url.searchParams.has('url') ? 'text/javascript' : TYPES[extname(f)] ?? 'application/octet-stream');
  if (url.searchParams.has('url')) res.end(`export default ${JSON.stringify(p)};`);
  else if (extname(f) === '.ts') res.end(stripTypeScriptTypes(readFileSync(f, 'utf8')));
  else res.end(readFileSync(f));
}).listen(0);
const bin = localChromium(), lvp = llvmpipeChromium(bin);
const browser = await chromium.launch(softwareLaunch(lvp ?? bin, o.renderer, lvp ? 'llvmpipe' : 'swiftshader'));
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('console', (m) => { if (m.type() !== 'debug' && !/GL Driver/.test(m.text())) console.log('page:', m.text().slice(0, 600)); });
  page.on('pageerror', (e) => console.error('page:', e.message, e.stack?.slice(0, 600)));
  if (o.renderer === 'webgpu') await page.addInitScript(grabInit);
  await page.goto(`http://127.0.0.1:${server.address().port}/?renderer=${o.renderer}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  await page.evaluate((a) => window.start(a), o);
  for (const v of o.views) {
    const url = await page.evaluate((a) => window.shoot(a), v);
    writeFileSync(join(out, `${v}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
} finally { await browser.close(); server.close(); }
