// TEMPORARY: how the game draws on a machine without a graphics card, three ways.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { serveVite } from '../visual/_serve.mjs';
const mode = process.argv[2], mute = process.argv.includes('mute'), tier = 'low';
const t0 = Date.now(), say = (...m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, ...m);
let exe = chromium.executablePath(), env = { ...process.env };
let args = ['--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required'];
if (mode === 'gl') args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
if (mode === 'sw') env = { ...env, VK_ICD_FILENAMES: join(dirname(exe), 'vk_swiftshader_icd.json'), LD_LIBRARY_PATH: dirname(exe) };
if (mode === 'mac') args.push('--use-angle=metal', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu');
if (mode === 'sw') args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan');
if (mode === 'lvp') {
  const own = resolve('/tmp/lvp-chrome'), from = dirname(exe);
  if (!existsSync(own)) { cpSync(from, own, { recursive: true }); execFileSync('gcc', ['-shared', '-fPIC', '-O2', '-o', join(own, 'libvk_swiftshader.so'), 'scripts/visual/lvp-shim.c', '-ldl'], { stdio: 'inherit' }); }
  exe = join(own, exe.split('/').pop());
  args.push('--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan');
  env = { ...env, VK_ICD_FILENAMES: '/usr/share/vulkan/icd.d/lvp_icd.json' };
}
say('exe', exe, readdirSync(dirname(exe)).filter((f) => /vk|vulkan|GLES/i.test(f)).join(' '));
const server = serveVite(4197, { preview: true, outDir: resolve('build-e2e') });
let browser;
try {
  await server.waitReady();
  browser = await chromium.launch({ executablePath: exe, args, env, headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning' || t.startsWith('@')) say(m.type(), t.slice(0, 400)); });
  page.on('pageerror', (e) => say('pageerror', e.message.slice(0, 300)));
  await page.addInitScript(([mode, mute]) => {
    if (mute) for (const n of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'executeBundles']) if (window.GPURenderPassEncoder) GPURenderPassEncoder.prototype[n] = () => {};
    if (mute && window.GPUComputePassEncoder) GPUComputePassEncoder.prototype.dispatchWorkgroups = () => {};
    window.__craftyE2eDprCap = 0.5;
    if (mode !== 'gl' && mode !== 'mac' && window.GPUAdapterInfo) Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false });
    if (mode === 'gl' || mode === 'mac') {
      const G = WebGL2RenderingContext.prototype, sum = {};
      for (const name of ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'readPixels', 'getBufferSubData', 'clientWaitSync', 'finish', 'texSubImage3D', 'texImage3D', 'texSubImage2D', 'generateMipmap', 'getError', 'getUniformBlockIndex', 'getActiveUniform', 'checkFramebufferStatus', 'validateProgram', 'blitFramebuffer', 'copyTexSubImage2D']) {
        const real = G[name];
        if (!real) continue;
        G[name] = function timed(...a) {
          const from = performance.now(), slow = /drawEl|drawAr|getProgramP|link/.test(name);
          if (slow && (sum[name]?.n ?? 0) % 50 === 0) console.log(`@ ${name} begins ${sum[name]?.n ?? 0}`);
          const out = real.apply(this, a), ms = performance.now() - from, s = (sum[name] ??= { n: 0, ms: 0, most: 0 });
          s.n += 1; s.ms += ms; s.most = Math.max(s.most, ms);
          if (ms > 300) console.log(`@ ${name} took ${Math.round(ms)} ms at ${Math.round(performance.now())}`);
          return out;
        };
      }
      setInterval(() => console.log(`@ sum ${JSON.stringify(Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, [v.n, Math.round(v.ms), Math.round(v.most)]])))}`), 10000);
    }
  }, [mode, mute]);
  await page.goto(`${server.url}/?seed=12345${mode === 'mac' ? '&renderer=webgl' : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.useGameStore === 'function' && window.__craftyTest?.ready?.(), null, { timeout: 60000 });
  say('ready');
  const look = () => page.evaluate(() => { const s = window.useGameStore.getState(); return { spawn: s.isSpawnChunkLoaded, drawn: s.worldDrawn, tier: s.qualityTier, frames: window.__craftyTest.call('readFrameloop')?.frames, by: window.__craftyTest.call('readRenderer'), started: s.gameStarted }; });
  const within = (p, ms) => Promise.race([p, new Promise((r) => { setTimeout(() => r('NO ANSWER'), ms); })]);
  await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore.getState()), null, { timeout: 120000 }).then(() => say('the world stands'), (e) => say(e.message.slice(0, 100)));
  say(JSON.stringify(await within(look(), 5000)));
  await within(page.evaluate((t) => window.__craftyTest.call('setQualityTier', t), tier), 5000);
  await within(page.evaluate(() => window.__craftyTest.call('forcePlay')), 5000);
  say('play');
  for (let i = 0; i < 12; i++) { await new Promise((r) => { setTimeout(r, 10000); }); say(JSON.stringify(await within(look(), 9000))); }
  await within(page.screenshot({ path: `try/${mode}${mute ? '-mute' : ''}.png` }).then(() => say('pictured')), 30000);
} catch (e) { say('FAILED', e.message); } finally { await Promise.race([browser?.close(), new Promise((r) => { setTimeout(r, 5000); })]); server.shutdown(); process.exit(0); }
