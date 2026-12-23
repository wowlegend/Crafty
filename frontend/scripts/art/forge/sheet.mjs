// Pictures of forged weapons, in the game's own held materials, sky and tone curve, without a GPU.
//   node scripts/art/forge/sheet.mjs out.png [--time 0.25] [--size 300x760] [--views front,side,back,hand] [--labels] a.glb b.glb ...
// Each file is one column a view. --lid 75 opens a crate, --tint '#ffb020' colours its light, --pitch looks from higher.
// `hand` is the first-person view: the game's viewmodel camera and resting fist.
//   node scripts/art/forge/sheet.mjs --icons src/ui/arms [--time 0.25] a.glb ...
//   node scripts/art/forge/sheet.mjs --film src/ui/arms src/render/models/crate.glb
// draws the crate opening as two strips, crate-film.webp and its light alone, crate-light.webp. --icons
// draws each file's small picture for the bag and the crates: slantwise, on nothing, 256 px (--px), <name>.webp.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { localChromium, llvmpipeChromium, softwareLaunch } from '../../visual/local-eyes.mjs';

const app = resolve(import.meta.dirname, '../../..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const labels = argv.includes('--labels') && argv.splice(argv.indexOf('--labels'), 1).length > 0;
const [w, h] = opt('size', '300x760').split('x').map(Number);
const o = { time: +opt('time', 0.25), views: opt('views', 'front').split(','), rows: +opt('rows', 1), zoom: +opt('zoom', 1), look: opt('look', ''), bg: opt('bg', ''), spin: +opt('spin', 0), pitch: +opt('pitch', 5), lid: +opt('lid', 0), tint: opt('tint', ''), w, h, labels };
const icons = opt('icons', '');
const px = +opt('px', 256);
const film = opt('film', '');
const [out, ...files] = icons || film ? [icons || film, ...argv] : argv;
const TYPES = { '.js': 'text/javascript', '.ts': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary' };
const page0 = `<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/","postprocessing":"/node_modules/postprocessing/build/index.js"}}</script>
<script type="module">import { draw, film, icon } from '/scripts/art/forge/sheetPage.js'; Object.assign(window, { draw, film, icon }); window.ready = true;</script>`;
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.setHeader('content-type', 'text/html'); res.end(page0); return; }
  let f = p.startsWith('/file/') ? resolve(files[+p.slice(6)]) : join(app, p);
  if (!existsSync(f) && f.endsWith('.js')) f = f.replace(/js$/, 'ts'); // './x.js' finds an x.ts, as it does in the game
  if (!existsSync(f)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream');
  res.end(f.endsWith('.ts') ? stripTypeScriptTypes(readFileSync(f, 'utf8')) : readFileSync(f));
}).listen(0);
const bin = localChromium();
const lvp = llvmpipeChromium(bin);
const browser = await chromium.launch(softwareLaunch(lvp ?? bin, 'webgl', lvp ? 'llvmpipe' : 'swiftshader'));
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('page:', m.text().slice(0, 400)); });
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.ready, null, { timeout: 8000 });
  const save = (name, url) => writeFileSync(name, Buffer.from(url.split(',')[1], 'base64'));
  if (film) {
    const [body, light] = await page.evaluate((a) => window.film(a), { url: '/file/0', time: o.time });
    save(join(film, 'crate-film.webp'), body);
    save(join(film, 'crate-light.webp'), light);
  } else if (icons) for (const [i, f] of files.entries()) {
    const slug = f.split('/').pop().replace(/^arm-|\.glb$/g, '');
    const url = await page.evaluate((a) => window.icon(a.a, a.px), { px, a: { url: `/file/${i}`, time: o.time, crate: slug === 'crate', pair: slug.endsWith('knives') } });
    save(join(icons, `${slug}.webp`), url);
  }
  else {
  const url = await page.evaluate((a) => window.draw(a), { ...o, files: files.map((f, i) => ({ url: `/file/${i}`, name: f.split('/').pop().replace(/^arm-|\.glb$/g, '').replaceAll('-', ' ') })) });
  save(out, url);
  }
} finally { await browser.close(); server.close(); }
