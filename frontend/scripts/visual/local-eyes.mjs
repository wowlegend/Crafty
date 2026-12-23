#!/usr/bin/env node
/**
 * local-eyes.mjs: look at the game from a machine with no GPU and no Playwright browser (a cloud session), on the real
 * WebGPU renderer or on WebGL: about 20 s to stand in the world, then 20 s a shot. It is a drafting eye, not a verdict: the pixels come from
 * SwiftShader, so read shape, colour, light and layout here, and leave frame time and the final look to look.yml.
 *
 * THE BROWSER. Playwright's own download host is closed to cloud sessions, so the binary comes from npm: the
 * @sparticuz/chromium tarball (MIT), unpacked once into ~/.cache/crafty-eyes with Node's own zlib. None of the package's
 * code runs. CRAFTY_CHROMIUM=<path> uses another binary.
 *
 * WEBGPU WITHOUT A GPU takes four things together (measured 2026-12-23 on Chromium 158, 4 cores): the SwiftShader
 * adapter switch, --enable-features=Vulkan (without it the device is destroyed at once), VK_ICD_FILENAMES naming the
 * SwiftShader driver, and LD_LIBRARY_PATH for the libraries beside the binary. Without the ICD the game's device was
 * lost in its first second and the page drew white under a live HUD.
 *
 * Needs a build: `npx vite build --outDir <dir>`.
 * Usage: node scripts/visual/local-eyes.mjs --build-dir <dir> [--renderer webgpu|webgl] [--out <dir>] [--size 800x500] [--frames 3]
 *          [--tier low|med|high] [--shots hearth@0.25,coast@0.5,eye:120@0.02,cam:-60/40/3/290/-5@0.48] [--seed N] [--query "&x=1"]
 *          [--hud] [--memory] [--eval "js"] [--driver swiftshader]
 *   cam:x/z/up/heading/pitch is a free camera `up` metres above the ground.
 *   hand:<weapon>[/<bearing>[/<swing step>/<t>]] is the player's own eye with that weapon in hand, its name's spaces as dots:
 *   hand:Iron.Sword/120, or hand:Everfrost/120/3/0.5 halfway through the third cut.
 *   mob:<type>[/<moment>[/<rank>]] is a monster held three metres off at a moment of the seam's stage() (idle, windup,
 *   hit), of an elite's rank if one is named; several joined by + stand side by side, and :<bearing> after the last turns
 *   the eye: mob:zombie/idle/blood+moss_brute/windup/bloodlord:20.
 *   hazard:<slam|lob|fire|line>/<ms>[/<bearing>] is one of the monsters' marks (src/game/mobHazards.ts) seven metres off, held
 *   that long after it was cast: hazard:slam/700, or hazard:fire/1200/80.
 *   a shot is a lookbook place (scripts/visual/_lookbook.mjs), or eye:<bearing>, at a dawn-origin time of day
 *   (0.02 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight).
 * Exit 0 = every shot written; 3 = could not look, with the reason.
 */
import { trackGpuMemory, gpuMemory } from '../perf/_gpuMemory.mjs';
import { trackGpuStalls, gpuStalls } from '../perf/_gpuStalls.mjs';
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';
import { serveVite, probePort } from './_serve.mjs';
import { initArgs, initScript, clearHostiles, holdActive, info, restingBody, setCycle } from './_lookbookPage.mjs';
import { LOOKBOOK_PLACES, WILD_PLACES } from './_lookbook.mjs';
import { grabInit } from './_grab.mjs';
import { computeHeight } from '../../src/world/heightAt.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';

const PORT = probePort(import.meta.url);
const CHROMIUM_NPM = '158.0.1';
const CACHE = join(homedir(), '.cache', 'crafty-eyes', CHROMIUM_NPM);
const WORLD_TIMEOUT_MS = 90000;
// The open side of the Hearth, and a mob turned to show its flank and its face.
const MOB_HEADING = 60;
const MOB_TURN = 40;
const MOB_GAP_M = 2.1;

/** The browser's path, fetched and unpacked on the first call. */
export function localChromium(dir = CACHE) {
  if (process.env.CRAFTY_CHROMIUM) return process.env.CRAFTY_CHROMIUM;
  const bin = join(dir, 'chromium');
  if (existsSync(bin)) return bin;
  mkdirSync(dir, { recursive: true });
  const tgz = execFileSync('npm', ['pack', `@sparticuz/chromium@${CHROMIUM_NPM}`, '--silent', '--ignore-scripts'], { cwd: dir, encoding: 'utf8' }).trim().split('\n').pop();
  execFileSync('tar', ['xzf', tgz], { cwd: dir });
  for (const name of ['swiftshader', 'fonts']) {
    const tar = join(dir, `${name}.tar`);
    writeFileSync(tar, brotliDecompressSync(readFileSync(join(dir, 'package', 'bin', `${name}.tar.br`))));
    execFileSync('tar', ['xf', tar], { cwd: dir });
  }
  // Written beside and renamed, so a run stopped halfway leaves no half browser for the next to start.
  writeFileSync(`${bin}.part`, brotliDecompressSync(readFileSync(join(dir, 'package', 'bin', 'chromium.br'))));
  chmodSync(`${bin}.part`, 0o755);
  renameSync(`${bin}.part`, bin);
  return bin;
}

const LVP_ICD = '/usr/share/vulkan/icd.d/lvp_icd.json';
const SHIM_SRC = new URL('./lvp-shim.c', import.meta.url).pathname;

/** The same browser with Mesa's llvmpipe behind WebGPU (lvp-shim.c says why), or null where the driver or a C compiler is
 *  missing: `apt-get install -y mesa-vulkan-drivers libvulkan-dev` gives both on a cloud session. */
export function llvmpipeChromium(bin, dir = join(homedir(), '.cache', 'crafty-eyes', 'lvp')) {
  if (!existsSync(LVP_ICD)) return null;
  const own = join(dir, 'chromium');
  if (existsSync(own)) return own;
  mkdirSync(dir, { recursive: true });
  try {
    execFileSync('gcc', ['-shared', '-fPIC', '-O2', '-o', join(dir, 'libvk_swiftshader.so'), SHIM_SRC, '-ldl'], { stdio: 'ignore' });
  } catch { return null; }
  for (const f of ['libEGL.so', 'libGLESv2.so', 'libvulkan.so.1', 'locales'].filter((n) => existsSync(join(bin, '..', n)))) cpSync(join(bin, '..', f), join(dir, f), { recursive: true });
  cpSync(bin, own);
  return own;
}

/** Playwright launch options for a software browser on `renderer`. */
export function softwareLaunch(bin, renderer = 'webgpu', driver = 'swiftshader') {
  const dir = resolve(bin, '..');
  if (driver === 'llvmpipe') {
    return {
      executablePath: bin,
      args: ['--no-sandbox', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'],
      env: { ...process.env, LD_LIBRARY_PATH: `/usr/lib/x86_64-linux-gnu:${dir}`, VK_ICD_FILENAMES: LVP_ICD },
    };
  }
  const gpu = renderer === 'webgpu'
    ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'] : [];
  return {
    executablePath: bin,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...gpu],
    env: { ...process.env, LD_LIBRARY_PATH: dir, FONTCONFIG_PATH: dir, VK_ICD_FILENAMES: join(dir, 'vk_swiftshader_icd.json') },
  };
}

/** PURE. "hearth@0.25,eye:120@0.5" as [{ name, place | heading, cycle }]; throws on a place nobody defined. */
export function parseShots(text, places = [...LOOKBOOK_PLACES, ...WILD_PLACES]) {
  return text.split(',').map((raw) => {
    const [what, at = '0.25'] = raw.trim().split('@');
    const cycle = Number(at);
    if (!(cycle >= 0 && cycle < 1)) throw new RangeError(`local-eyes: "${raw}" needs a time of day from 0 to 1`);
    const name = `${what.replace(':', '-')}-${cycle.toFixed(2)}`;
    if (what.startsWith('eye:')) {
      const heading = Number(what.slice(4));
      if (!Number.isFinite(heading)) throw new RangeError(`local-eyes: "${raw}" needs a bearing in degrees`);
      return { name, heading, cycle };
    }
    if (what.startsWith('hand:')) {
      const [weapon, bearing = '120', step, t = '0.5'] = what.slice(5).split('/');
      return { name: name.replaceAll('/', '_'), heading: Number(bearing), hold: weapon.replaceAll('.', ' '), swing: step ? { kind: 'swing', step: Number(step), t: Number(t) } : null, cycle };
    }
    if (what.startsWith('mob:')) {
      const [list, bearing = MOB_HEADING] = what.slice(4).split(':');
      const mobs = list.split('+').map((m, i, all) => {
        const [type, moment = 'idle', elite = null] = m.split('/');
        const off = i - (all.length - 1) / 2;
        return { type, moment, elite, side: off * MOB_GAP_M, distance: 3 + Math.min(2, all.length - 1), yawDeg: all.length > 1 ? off * -18 : MOB_TURN };
      });
      return { name: name.replaceAll('/', '-').replaceAll(':', '-'), heading: Number(bearing), mobs, cycle };
    }
    if (what.startsWith('hazard:')) {
      const [kind, ms = '600', bearing = String(MOB_HEADING)] = what.slice(7).split('/');
      return { name: name.replaceAll('/', '-'), heading: Number(bearing), hazard: { kind, at: Number(ms) }, cycle };
    }
    if (what.startsWith('cam:')) {
      // cam:x/z/up/heading/pitch: a free camera `up` metres over the ground (or the sea) of the default seed.
      const [x, z, up, heading, pitch = 0] = what.slice(4).split('/').map(Number);
      if (![x, z, up, heading, pitch].every(Number.isFinite)) throw new RangeError(`local-eyes: "${raw}" needs cam:x/z/up/heading/pitch`);
      return { name: name.replaceAll('/', '_'), cam: { x, z, up, heading, pitch }, cycle };
    }
    const place = places.find((p) => p.id === what);
    if (!place) throw new RangeError(`local-eyes: no place "${what}"; give eye:<bearing>, mob:<type>, hazard:<kind> or one of ${places.map((p) => p.id).join(', ')}`);
    return { name, place, cycle };
  });
}

const seedOf = () => Number(process.argv[process.argv.indexOf('--seed') + 1] * (process.argv.includes('--seed') ? 1 : NaN)) || undefined;
let noise = null;
/** The ground of the default seed, by the generator. */
export const groundAt = (x, z) => computeHeight((noise ??= makeWorldNoise(seedOf())).noise2D, x, z).baseHeight;

/** PURE. A free camera shot as the lookbook's pose. The ground is the generator's own height. */
export function camPose({ x, z, up, heading, pitch }) {
  const y = Math.max(groundAt(x, z), SEA_LEVEL) + up;
  const h = heading * Math.PI / 180;
  const p = pitch * Math.PI / 180;
  return { position: [x, y, z], lookAt: [x + Math.sin(h) * Math.cos(p) * 20, y + Math.sin(p) * 20, z - Math.cos(h) * Math.cos(p) * 20] };
}

/** Two drawn frames, so the shot shows what was just set. */
const frames = (page, n) => page.evaluate((k) => new Promise((done) => {
  const tick = () => { if (k-- <= 0) done(); else requestAnimationFrame(tick); };
  tick();
}), n);

/** The chunk under a free camera is on screen, and no chunk has arrived for a second and a half. */
async function groundIn(page, { x, z }) {
  const key = `${Math.floor(x / CHUNK_SIZE)}_${Math.floor(z / CHUNK_SIZE)}`;
  const from = Date.now();
  let count = -1;
  let since = Date.now();
  while (Date.now() - from < WORLD_TIMEOUT_MS) {
    const chunks = (await info(page)).chunks;
    if (chunks.length !== count) { count = chunks.length; since = Date.now(); }
    if (chunks.includes(key) && Date.now() - since > 1500) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`the ground at ${x}, ${z} never came in`);
}

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
  const renderer = arg('--renderer', 'webgpu');
  const out = resolve(arg('--out', '/tmp/crafty-eyes'));
  const [width, height] = arg('--size', '800x500').split('x').map(Number);
  const shots = parseShots(arg('--shots', 'hearth@0.25,eye:120@0.25'));
  const tier = arg('--tier', 'med');
  const js = arg('--eval', ''); // run in the page before each shot: window.__craftyLookbook.three() is the scene, camera and renderer
  mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
  const server = serveVite(PORT, { preview: true, outDir: resolve(arg('--build-dir', 'build')) });
  let browser = null;
  try {
    await server.waitReady();
    const bin = localChromium();
    const lvp = arg('--driver', '') === 'swiftshader' ? null : llvmpipeChromium(bin);
    browser = await chromium.launch(softwareLaunch(lvp ?? bin, renderer, lvp ? 'llvmpipe' : 'swiftshader'));
    say(lvp ? 'driver llvmpipe' : 'driver SwiftShader (apt-get install -y mesa-vulkan-drivers libvulkan-dev draws five times faster)');
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = new Map();
    page.on('pageerror', (e) => { const k = String(e.message).slice(0, 160); errors.set(k, (errors.get(k) ?? 0) + 1); });
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver|index count of 0/.test(m.text())) say(`console ${m.text().slice(0, 300)}`);
    });
    await page.addInitScript(grabInit);
    await page.addInitScript(() => { window.__craftySkyAtOnce = true; });
    if (process.argv.includes('--memory')) { await page.addInitScript(trackGpuMemory); await page.addInitScript(trackGpuStalls); }
    await page.addInitScript(initScript, initArgs());
    await page.goto(`${server.url}/?lookbook=1&renderer=${renderer}&seed=${arg('--seed', '12345')}${arg('--query', '')}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__craftyLookbook, null, { timeout: 30000 });
    await page.evaluate((t) => window.__craftyLookbook.pinTier(t), tier);
    await page.waitForFunction(() => window.__craftyLookbook.info().worldBuilt, null, { timeout: WORLD_TIMEOUT_MS, polling: 500 });
    say('world built');
    if (!(await holdActive(page)).held) throw new Error('the input gate never held live');
    const stand = await restingBody(page);
    say(`standing at ${JSON.stringify(stand)}`);
    for (const s of shots) {
      if (s.cam) await page.evaluate((p) => window.__craftyLookbook.pose(p), camPose(s.cam));
      else if (s.place) await page.evaluate((p) => window.__craftyLookbook.pose(p), { position: s.place.position, lookAt: s.place.lookAt });
      else {
        await page.evaluate(([p, h]) => { const l = window.__craftyLookbook; l.clear(); l.stand({ position: p }); l.look({ heading: h, pitch: 0 }); }, [stand, s.heading]);
      }
      // The first shot of a run can come before play has faced the player its own way, once: turn until the view stays turned.
      const turn = async () => {
        for (let i = 0; i < 8 && s.heading !== undefined; i++) {
          await page.evaluate((h) => window.__craftyLookbook.look({ heading: h, pitch: 0 }), s.heading);
          await frames(page, 2);
          if (Math.abs(((((await info(page)).heading - s.heading) % 360) + 540) % 360 - 180) < 1) return;
        }
      };
      if (s.cam) await groundIn(page, s.cam);
      if (s.hold) {
        await page.evaluate(([w, p]) => { window.__craftyLookbook.hold(w); window.__craftyLookbook.handPose(p); }, [s.hold, s.swing]);
        await page.waitForTimeout(2500); // its file, and its first shaders
      }
      if (js) await page.evaluate(js);
      await setCycle(page, s.cycle);
      await frames(page, Number(arg('--frames', 3)));
      await clearHostiles(page);
      await setCycle(page, s.cycle);
      await turn();
      for (const m of s.mobs ?? []) await page.evaluate((o) => window.__craftyLookbook.stage(o), m);
      if (s.mobs) { // each comes up out of the ground once its model is here (src/render/MobModel.tsx)
        await page.waitForFunction(() => { let here = true; window.__craftyLookbook.three().scene.traverse((o) => { if (o.name === 'mob' && o.userData.entity.unmade) here = false; }); return here; }, null, { timeout: 60000 });
        await page.waitForTimeout(700);
      }
      if (s.hazard) await page.evaluate((h) => window.__craftyLookbook.hazard(h), s.hazard);
      await frames(page, s.mobs || s.hazard ? 6 : 2);
      if (process.argv.includes('--hud') || renderer !== 'webgpu') await page.screenshot({ path: join(out, `${s.name}.png`), timeout: 60000 });
      else writeFileSync(join(out, `${s.name}.png`), Buffer.from((await page.evaluate(() => window.__grab())).split(',')[1], 'base64'));
      if (s.mobs || s.hazard) await page.evaluate(() => window.__craftyLookbook.unstage());
      say(`${s.name}.png`);
    }
    const end = await info(page);
    const stalls = await page.evaluate(gpuStalls);
    if (stalls) say(`longest on the card:\n  ${stalls.long.join('\n  ')}`);
    const held = await page.evaluate(gpuMemory, 24);
    if (held) say(`on the card: ${held.now} MB now, ${held.most} at the most${held.lost ? `; LOST ${held.lost}` : ''}\n  ${held.list.join('\n  ')}`);
    say(`drew with ${end.gl?.renderer ?? 'unknown'}, tier ${end.tier}, dpr ${end.gl?.dpr}`);
    for (const [text, n] of errors) say(`page error x${n}: ${text}`);
  } finally {
    await server.shutdown(browser);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(() => process.exit(0), (e) => { console.error(`local-eyes: COULD NOT LOOK: ${e.message}`); process.exit(3); });
}
