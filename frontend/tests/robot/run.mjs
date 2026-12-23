#!/usr/bin/env node
/**
 * run.mjs: the robot player. It plays the build players get (`npm run build`) from the title screen on, in a real browser,
 * with a person's limits and only what a person presses: keys and a mouse, or fingers on a tablet. Time is stepped, so an
 * hour of play takes minutes and a slow machine plays the same game as a fast one. It stops at the first thing a player
 * could not get past, says what it was doing, and leaves a picture.
 *
 *   node tests/robot/run.mjs                       the whole journey, on a keyboard and mouse
 *   node tests/robot/run.mjs --hands touch         the same on a tablet; --hands phone, on a phone held sideways
 *   node tests/robot/run.mjs --legs "title,first fight,first errand"      some of it (each leg starts where the last ended)
 *   node tests/robot/run.mjs --save tests/saves/2026-12-23-pup-and-glider.json --legs "title,death"    from a save
 *   --pictures stops leaves a picture only where it stopped (drawing the world in software takes longer than playing it)
 *   --profile says after each leg where the page's processor time went
 *   options: --seed 1  --skill steady|skilled  --build-dir build  --out robot-out (pictures and result.json)  --keep-going
 *
 * Exit 0 it got to the end, 1 it did not, 2 it could not start. The legs are in tests/robot/legs and tests/robot/missions.
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { chromium } from '@playwright/test';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json' };

/** The build as a static host serves it. */
export function serve(dir) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(dir, path);
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) { if (extname(path)) { res.writeHead(404).end(); return; } file = join(dir, 'index.html'); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

/** The robot's own code as one script, for the page to run before the game's. */
export async function bundleRobot() {
  const out = await build({
    root: ROOT, configFile: false, logLevel: 'error', publicDir: false,
    build: { write: false, minify: false, target: 'esnext', lib: { entry: join(HERE, 'page/index.js'), formats: ['iife'], name: 'CraftyRobot' } },
  });
  return [out].flat()[0].output.find((o) => o.type === 'chunk').code;
}

/** The page's processor time from now on; the function it returns answers with where most of it went. */
async function startProfile(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  return async () => {
    const { profile } = await cdp.send('Profiler.stop');
    await cdp.detach();
    const at = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), parent = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    profile.samples.forEach((id, i) => {
      const n = at.get(id), up = at.get(parent.get(id)), name = (x) => (x ? `${x.callFrame.functionName || '(anonymous)'} ${x.callFrame.url.split('/').pop()}:${x.callFrame.lineNumber + 1}:${x.callFrame.columnNumber + 1}` : '');
      const k = `${name(n)} < ${name(up)}`;
      self.set(k, (self.get(k) ?? 0) + profile.timeDeltas[i] / 1000);
    });
    return [...self].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, ms]) => `${ms.toFixed(0)} ms ${k}`);
  };
}

async function main() {
  const dir = resolve(ROOT, arg('build-dir', 'build'));
  const out = resolve(ROOT, arg('out', 'robot-out'));
  const hands = arg('hands', 'keys'), skill = arg('skill', 'steady'), seed = Number(arg('seed', 1));
  mkdirSync(out, { recursive: true });
  if (!existsSync(join(dir, 'index.html'))) await build({ root: ROOT, logLevel: 'error', build: { outDir: dir } });
  const code = await bundleRobot();
  const server = await serve(dir);
  const results = [], pageErrors = [];
  let browser, reached = 0, names = [];
  try {
    browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    const fingers = { hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
    const context = await browser.newContext({ serviceWorkers: 'block', ...{ touch: { ...fingers, viewport: { width: 1024, height: 700 } }, phone: { ...fingers, viewport: { width: 956, height: 440 } } }[hands] ?? { viewport: { width: 1280, height: 720 } } });
    const page = await context.newPage();
    page.on('pageerror', (e) => { pageErrors.push(e.message); console.error(`  page error: ${e.message.slice(0, 300)}\n${(e.stack ?? '').split('\n').slice(1, 5).join('\n')}`); });
    await page.addInitScript(code);
    const save = arg('save');
    if (save) {
      // A save is one world in the browser's own storage, as the game keeps them (src/game/worldSaves.ts).
      const { id, name, created_at, is_owner, saved_at, ...data } = JSON.parse(readFileSync(resolve(ROOT, save), 'utf8'));
      await page.addInitScript(({ id, entry, data }) => {
        if (localStorage.getItem('robot-save')) return;
        for (const [k, v] of Object.entries({ 'robot-save': 1, crafty_world_saves: [entry], [`crafty_world_save_${id}`]: data })) localStorage.setItem(k, JSON.stringify(v));
        localStorage.setItem('crafty_active_world', id);
      }, { id, entry: { id, name, created_at, is_owner, saved_at }, data });
      results.kept = data.progression;
    }
    const open = async () => {
      await page.waitForFunction(() => window.useGameStore?.getState().isSpawnChunkLoaded && window.useGameStore.getState().playerRigidBodyRef?.current, null, { timeout: 90000, polling: 250 });
      await page.evaluate((o) => { window.__robot.begin(o); window.__robot.blind(true); }, { hands: hands === 'phone' ? 'touch' : hands, skill, seed });
    };
    const shoot = async (name) => {
      const file = join(out, `${name.replace(/\W+/g, '-')}-${hands}.jpg`);
      try {
        await page.evaluate(async () => { await window.__robot.step(60); window.__robot.blind(false); await window.__robot.step(2); });
        await page.screenshot({ path: file, type: 'jpeg', quality: 70, timeout: 60000 });
        await page.evaluate(() => window.__robot.blind(true));
      } catch (e) { console.error(`  no picture: ${e.message.split('\n')[0]}`); }
      return file;
    };
    /** Close the page on a world and open it again: what the title offers and what comes back. */
    const reload = async (name) => {
      const t0 = Date.now(), r = { name, ok: false, error: null, out: {}, game: 0, real: 0, did: {}, said: [] };
      const before = await page.evaluate(async () => { await window.__robot.wait(20); return { ...window.__robot.keep(), at: window.__robot.at() }; }); // 20 s: an autosave comes every few
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
      await open();
      const offered = await page.evaluate(() => !!document.querySelector('[data-testid="title-continue"]'));
      const played = offered && await page.evaluate(() => window.__robot.play('title'));
      const after = await page.evaluate(() => ({ ...window.__robot.keep(), at: window.__robot.at() }));
      const lost = Object.keys(before).filter((k) => k !== 'at' && JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k}: ${JSON.stringify(before[k])} came back as ${JSON.stringify(after[k])}`);
      const moved = Math.hypot(before.at.x - after.at.x, before.at.z - after.at.z);
      if (moved > 4) lost.push(`the player stood ${moved.toFixed(0)} m from where they left`);
      r.error = !offered ? 'the title does not offer Continue after a reload' : !played.ok ? played.error : lost.join('; ') || null;
      return { ...r, ok: !r.error, out: { moved: +moved.toFixed(1) }, game: 20 + (played?.game ?? 0), real: (Date.now() - t0) / 1000 };
    };
    const start = `${server.url}/?renderer=webgl${save ? '' : `&seed=${seed}`}`;
    // After a leg that stopped, the next begins where the last good one ended: the save of that moment, opened again.
    let good = null;
    const keepGood = async () => { good = await page.evaluate(async () => { await window.__robot.wait(10); return Object.entries({ ...localStorage }); }); };
    const backToGood = async () => {
      await page.goto(`${server.url}/nothing.txt`); // a page of the same site without the game, which would save over it
      await page.evaluate((all) => { localStorage.clear(); for (const [k, v] of all) localStorage.setItem(k, v); }, good);
      await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await open();
      return (await page.evaluate(() => window.__robot.play('title'))).error;
    };
    await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await open();
    if (save && !await page.evaluate((was) => !!document.querySelector('[data-testid="title-continue"]') && window.useGameStore.getState().level >= was.level, results.kept)) throw new Error('the title does not go on with the save it was given');
    const all = await page.evaluate(() => window.__robot.legs);
    const want = arg('legs')?.split(',').map((s) => s.trim());
    const legs = want ? want.map((n) => all.find((l) => l.name === n) ?? { name: n, missing: true }) : all;
    if (legs.some((l) => l.missing)) throw Object.assign(new Error(`no leg named ${legs.filter((l) => l.missing).map((l) => l.name)}: ${all.map((l) => l.name).join(', ')}`), { code: 2 });
    names = legs.map((l) => l.name);
    for (const leg of legs) {
      const guard = new Promise((_, no) => { setTimeout(() => no(new Error(`the page stopped answering during "${leg.name}"`)), (leg.limit + 60) * 1000).unref(); });
      const since = Date.now();
      const pulse = setInterval(() => page.evaluate(() => window.__robot.pulse()).then((s) => console.log(`  ... ${leg.name}, ${((Date.now() - since) / 1000).toFixed(0)} s: ${s}`), () => {}), 45000);
      const slow = has('profile') && await startProfile(page);
      const r = await Promise.race([leg.reload ? reload(leg.name) : page.evaluate((n) => window.__robot.play(n), leg.name), guard]);
      clearInterval(pulse);
      if (slow) for (const line of await slow()) console.log(`       ${line}`);
      results.push(r);
      const bad = pageErrors.splice(0);
      if (bad.length && r.ok) { r.ok = false; r.error = `the page threw: ${bad[0]}`; }
      console.log(`${r.ok ? 'ok  ' : 'STOP'} ${leg.name} (${r.game.toFixed(0)} s played in ${r.real.toFixed(0)} s) ${JSON.stringify(r.out ?? {})} ${JSON.stringify(r.did)}`);
      for (const s of r.said) console.log(`       ${s}`);
      if (r.ok) reached += 1; else console.log(process.env.GITHUB_ACTIONS ? `::error title=The robot stopped at "${leg.name}" (${hands})::${r.error.replaceAll('%', '%25').replaceAll('\n', '%0A')}` : `       ${r.error}`);
      if (!r.ok || arg('pictures', 'all') === 'all') r.picture = await shoot(leg.name);
      if (r.ok) { if (has('keep-going') && leg.name !== 'title') await keepGood(); continue; }
      if (!has('keep-going')) break;
      const why = good ? await backToGood() : 'nothing was saved yet';
      if (why) { console.log(`       and could not go on: ${why}`); break; }
    }
  } catch (e) {
    console.error(e.message); process.exitCode = e.code === 2 ? 2 : 1;
  } finally {
    await browser?.close().catch(() => {});
    server.close();
  }
  writeFileSync(join(out, `result-${hands}.json`), JSON.stringify({ hands, skill, seed, reached, of: names.length, legs: results }, null, 1));
  const game = results.reduce((a, r) => a + (r?.game ?? 0), 0), real = results.reduce((a, r) => a + (r?.real ?? 0), 0);
  console.log(`\nrobot (${hands}): ${reached} of ${names.length} legs, ${(game / 60).toFixed(0)} min of play in ${(real / 60).toFixed(1)} min${reached === names.length && names.length ? '' : `; stopped at ${results.filter((r) => !r?.ok).map((r) => `"${r?.name}"`).join(', ') || 'the start'}`}`);
  process.exit(process.exitCode || (names.length && reached === names.length ? 0 : 1));
}

if (import.meta.main) main();
