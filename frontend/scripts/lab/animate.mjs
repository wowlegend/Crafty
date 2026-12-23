// animate.mjs <packages> <out>: moves for any skeleton from a sentence, with UniMate in a real browser on this machine's GPU.
// order.json's `animate` list is [{ rig | skeleton, name, prompts: [...], seeds? }]; rig is a GLB in the repo or an https address,
// skeleton one of UniMate's own (dog, cat, horse, trex, spider, eagle, parrot).
// Each result is a GLB of the rig with one clip at 30 fps, about two seconds long.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';

const [pkg, out] = process.argv.slice(2).map((p) => resolve(p));
const { animate: list } = JSON.parse(readFileSync(new URL('./order.json', import.meta.url), 'utf8'));
mkdirSync(join(pkg, 'www'), { recursive: true }); mkdirSync(out, { recursive: true });
writeFileSync(join(pkg, 'entry.js'), readFileSync(new URL('./animatePage.js', import.meta.url)));
execFileSync(join(pkg, 'node_modules/.bin/esbuild'), ['entry.js', 'node_modules/@kaminos/unimate-webgpu/unimate-rig-labels-worker.js', '--bundle', '--format=esm', '--splitting', '--outdir=www', '--entry-names=[name]', '--target=esnext'], { cwd: pkg, stdio: 'inherit' });
const server = createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><script type="module" src="/entry.js"></script>'); return; }
  try { r.setHeader('content-type', 'text/javascript'); r.end(readFileSync(join(pkg, 'www', p.replaceAll('..', '')))); } catch { r.statusCode = 404; r.end(); }
}).listen(4299);
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const made = [];
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 500)));
  await page.goto('http://localhost:4299/');
  await page.waitForFunction(() => window.animate);
  for (const job of list) {
    const bytes = !job.rig ? null : /^https:/.test(job.rig) ? Buffer.from(await (await fetch(job.rig)).arrayBuffer()) : readFileSync(job.rig);
    for (const prompt of job.prompts) {
      for (const seed of job.seeds ?? [1]) {
        const t0 = Date.now(); const file = `${job.name}-${prompt.toLowerCase().replace(/[^a-z]+/g, '-').slice(0, 60)}-${seed}.glb`;
        try {
          const r = await page.evaluate((a) => window.animate(a), { b64: bytes?.toString('base64'), skeleton: job.skeleton, name: job.name, prompt, seed, restRotation: job.restRotation ?? null });
          writeFileSync(join(out, file), Buffer.from(r.glb, 'base64'));
          made.push({ file, rig: job.rig, prompt, seed, seconds: (Date.now() - t0) / 1000, labels: r.labels, report: r.report });
          console.log(`${file} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
        } catch (e) { made.push({ file, error: String(e).slice(0, 600) }); console.log(`${file} FAILED ${String(e).slice(0, 600)}`); }
      }
    }
  }
} finally {
  writeFileSync(join(out, 'made.json'), JSON.stringify(made, null, 1));
  await browser.close(); server.close();
}
if (!made.some((m) => !m.error)) process.exit(1);
