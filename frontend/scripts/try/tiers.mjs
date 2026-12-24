// Which shader is built for other targets than it is drawn to, as the tier steps. node scripts/try/tiers.mjs
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { bundleRobot, openPage, serve } from '../../tests/robot/run.mjs';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const code = await bundleRobot(), server = await serve(join(import.meta.dirname, '../../build')), soft = softCard();
const browser = await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const end = setTimeout(() => { console.log('out of time'); process.exit(1); }, 330_000);
try {
  const { page } = await openPage(browser, 'keys');
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 300)));
  page.on('console', (m) => { if (/^(say|TSL|THREE)/.test(m.text()) || m.type() === 'error') console.log(m.text().slice(0, 1500)); });
  await page.addInitScript(takeSoftCard);
  await page.addInitScript(code);
  await page.addInitScript(() => {
    const text = new WeakMap(), D = GPUDevice.prototype, seen = window.__seen = {};
    const { createShaderModule: module, createRenderPipeline: at, createRenderPipelineAsync: aside } = D;
    D.createShaderModule = function (d) { const m = module.call(this, d); text.set(m, d.code); return m; };
    const look = (how, d) => {
      const wgsl = d.fragment && text.get(d.fragment.module); if (!wgsl) return;
      const body = wgsl.slice(wgsl.indexOf('@fragment')), out = /->\s*(@location\(0\)|\w+)/.exec(body)?.[1], struct = out && out[0] !== '@' ? new RegExp(`struct ${out}\\s*\\{([^}]*)`).exec(wgsl)?.[1] ?? '' : '@location(0)';
      const outs = (struct.match(/@location/g) ?? []).length, asks = [...d.fragment.targets].length;
      const k = `${window.useGameStore?.getState().qualityTier} ${d.label.replace(/_\d+$/, '')} ${asks}`; seen[k] = (seen[k] ?? 0) + 1;
      if (outs !== asks) console.log(`say ${how} ${d.label} at ${window.useGameStore?.getState().qualityTier}: ${outs} outputs for ${asks} targets (${[...d.fragment.targets].map((t) => t.format)}) out ${out} ${struct.replace(/\s+/g, ' ').slice(0, 300)} || ${body.slice(0, 200).replace(/\s+/g, ' ')} || ${new Error().stack.split('\n').slice(2, 9).join(' < ')}`);
    };
    D.createRenderPipeline = function (d) { look('at once', d); return at.call(this, d); };
    D.createRenderPipelineAsync = function (d) { look('aside', d); return aside.call(this, d); };
  });
  await page.goto(`${server.url}/?seed=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.useGameStore?.getState().worldDrawn && window.useGameStore.getState().playerRigidBodyRef?.current, null, { timeout: 90000, polling: 250 });
  await page.evaluate(() => { window.__robot.begin({ hands: 'keys', skill: 'steady', seed: 1 }); window.__robot.blind(true); });
  console.log('title', JSON.stringify(await page.evaluate(() => window.__robot.play('title'))).slice(0, 200));
  for (const tier of ['med', 'low', 'med', 'high', 'low', 'high', 'med', 'low']) {
    const t = Date.now();
    await page.evaluate((to) => window.useGameStore.setState({ qualityTier: to }), tier);
    for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__robot.step(20)); await new Promise((ok) => setTimeout(ok, 300)); }
    console.log(tier, `${Date.now() - t} ms`);
  }
  console.log(JSON.stringify(await page.evaluate(() => window.__seen)));
} catch (e) { console.log(e.message.slice(0, 900)); } finally { await browser.close(); }
clearTimeout(end); server.close(); process.exit(0);
