// What is written to the card, by whom. node scripts/try/weigh.mjs
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { bundleRobot, openPage, serve } from '../../tests/robot/run.mjs';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const code = await bundleRobot(), server = await serve(join(import.meta.dirname, '../../build')), soft = softCard();
const browser = await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const end = setTimeout(() => { console.log('out of time'); process.exit(1); }, 330_000);
try {
  const { page } = await openPage(browser, 'phone');
  await page.addInitScript(takeSoftCard);
  await page.addInitScript(code);
  await page.addInitScript(() => {
    const now = performance.now.bind(performance), w = window.__w = {};
    const add = (k, bytes, ms) => { const o = w[k] ??= [0, 0, 0]; o[0]++; o[1] += bytes; o[2] += ms; };
    const wrap = (P, name, of) => { const real = P[name]; P[name] = function (...a) { const t = now(), r = real.apply(this, a); add(...of(a), now() - t); return r; }; };
    const Q = GPUQueue.prototype, E = GPUCommandEncoder.prototype, D = GPUDevice.prototype;
    wrap(Q, 'writeBuffer', ([b, , data, , size]) => [`write ${b.label} (${b.size})`, size ? size * (data.BYTES_PER_ELEMENT ?? 1) : data.byteLength]);
    wrap(Q, 'writeTexture', ([t, , , s]) => [`texture ${t.texture.label} ${t.texture.format}`, (s.width ?? s[0]) * (s.height ?? s[1] ?? 1) * (s.depthOrArrayLayers ?? s[2] ?? 1)]);
    wrap(Q, 'copyExternalImageToTexture', ([, t, s]) => [`image ${t.texture.label}`, (s.width ?? s[0]) * (s.height ?? s[1] ?? 1)]);
    wrap(Q, 'submit', () => ['submit', 0]);
    for (const n of ['beginRenderPass', 'beginComputePass', 'copyTextureToTexture', 'copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'resolveQuerySet']) wrap(E, n, () => [n, 0]);
    for (const n of ['createBindGroup', 'createBuffer', 'createTexture', 'createShaderModule', 'createCommandEncoder']) wrap(D, n, ([d]) => [n, n === 'createBuffer' ? d.size : 0]);
    wrap(GPUBuffer.prototype, 'mapAsync', () => ['mapAsync', 0]);
    wrap(GPUCanvasContext.prototype, 'getCurrentTexture', () => ['getCurrentTexture', 0]);
  });
  await page.goto(`${server.url}/?seed=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.useGameStore?.getState().worldDrawn && window.useGameStore.getState().playerRigidBodyRef?.current, null, { timeout: 90000, polling: 250 });
  const tell = async (what, r) => { console.log('====', what, r ? `${r.ok} ${r.did.steps} steps in ${r.real.toFixed(1)} s` : ''); for (const [k, [n, b, ms]] of (await page.evaluate(() => { const w = Object.entries(window.__w); for (const k in window.__w) delete window.__w[k]; return w; })).sort((a, b) => b[1][2] - a[1][2]).slice(0, 26)) console.log(`== ${ms.toFixed(0)} ms ${n} times ${(b / 1048576).toFixed(1)} MB ${k}`); };
  await tell('open');
  await page.evaluate(() => { window.__robot.begin({ hands: 'touch', skill: 'steady', seed: 1 }); window.__robot.blind(true); });
  for (const leg of ['title', 'first fight', 'first errand', 'works']) await tell(leg, await page.evaluate((l) => window.__robot.play(l), leg));
} catch (e) { console.log(e.message.slice(0, 900)); } finally { await browser.close(); }
clearTimeout(end); server.close(); process.exit(0);
