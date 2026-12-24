// The tier set low as the first play begins, on the clock on the wall. node scripts/try/live.mjs
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { serveVite } from '../visual/_serve.mjs';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';
import { noPicture } from '../../tests/_support/noPicture.js';

const watch = /addInitScript\((\(\) => \{\n {4}const text[\s\S]*?\n {2}\})\);/.exec(readFileSync(new URL('tiers.mjs', import.meta.url), 'utf8'))[1];
const server = serveVite(4197, { preview: true, outDir: resolve('build-e2e') }), t0 = Date.now(), say = (...m) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...m);
for (const [first, delay] of [['high', 1500], ['high', 1500], ['high', 700], ['high', 3000]]) {
  const browser = await chromium.launch(softCard());
  try {
    await server.waitReady();
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || t.startsWith('say')) && !/SURVEY/.test(t)) say(t.slice(0, 5000)); });
    page.on('pageerror', (e) => say('page error', e.message.slice(0, 300)));
    await page.addInitScript(takeSoftCard);
    await page.addInitScript(noPicture);
    await page.addInitScript(`(${watch})()`);
    await page.addInitScript((ms) => { window.__craftyE2eDprCap = 0.5; const D = GPUDevice.prototype, aside = D.createRenderPipelineAsync; if (ms) D.createRenderPipelineAsync = async function (d) { const p = await aside.call(this, d); await new Promise((ok) => setTimeout(ok, ms)); return p; }; }, delay);
    await page.addInitScript(() => {
      Error.stackTraceLimit = 60;
      const D = GPUDevice.prototype, module = D.createShaderModule;
      D.createShaderModule = function (d) {
        const outs = (/struct OutputStruct\s*\{([^}]*)/.exec(d.code)?.[1].match(/@location/g) ?? []).length;
        if (/@fragment/.test(d.code) && /vCoverAlbedo/.test(d.code) && outs === 1) console.log(`say GRASS alone ${d.label} ${window.useGameStore?.getState().qualityTier} ${new Error().stack.split('\n').slice(2).map((l) => l.replace(/\s+at /, '').replace(/https?:[^)]*\//, '')).join(' < ')}`);
        return module.call(this, d);
      };
    });
    await page.goto(`${server.url}/?seed=12345`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.useGameStore === 'function' && window.__craftyTest?.ready?.(), null, { timeout: 60000 });
    await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 60000 });
    const tell = async (what) => say(what, await page.evaluate(() => { const s = window.useGameStore.getState(), g = Object.keys(window.__seen).filter((k) => /grass|cover/.test(k)); return `${s.qualityTier} ${g.join('; ')}`; }));
    await tell(`${first} ${delay}: the world stands`);
    await page.evaluate((t) => window.__craftyTest.call('setQualityTier', t), first);
    await page.evaluate(() => window.__craftyTest.call('forcePlay'));
    for (const t of [null, 'low', 'med', 'low']) { if (t) await page.evaluate((to) => window.__craftyTest.call('setQualityTier', to), t); await new Promise((ok) => setTimeout(ok, 5000)); await tell(t ?? 'play'); }
  } catch (e) { say(e.message.slice(0, 500)); } finally { await browser.close(); }
}
server.shutdown(); process.exit(0);
