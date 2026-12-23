#!/usr/bin/env node
/**
 * film.mjs: a blow, frame by frame. The real game on the stepped clock (_steppedClock.js), drawn, with chosen monsters in
 * front of the player and one thing done to them, shot every few milliseconds of game time into one contact sheet. A
 * swing lasts a fifth of a second: this is how to see it on a machine that draws two frames a second.
 *
 *   node scripts/play/film.mjs --weapon "Everfrost" --do heavy --group zombie+zombie+moss_brute --at 0,60,120,200,300,500
 *   options: --do light|heavy|string|none|"js"   --dist 3.5 (metres ahead)  --spread 60 (degrees)  --level N  --night  --hour 12  --health 40 (theirs)
 *            --set '{"frostCharge":1}' (store fields)  --look -8 (pitch, degrees)  --size 640x400  --cols 3  --out sheet.jpg
 *            --url http://... (a server already up)  --renderer webgpu  --query '&powers=steel' (more of the address)
 *            --clip 4 --fps 30 --out fight.mp4 (seconds of it as a film at its true speed, in place of a sheet; needs ffmpeg)
 *   node scripts/play/film.mjs --opening new --at 600,2500,8000,17000     a new profile's first minutes, played by the bot
 *            of that skill (_bot.js), shot at these moments of play
 * `--do "js"` runs with { S, store, methods, mobs, clock } in scope. Times are from the press; a heavy's from its release.
 */
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { installSteppedClock } from './_steppedClock.js';
import { serveVite } from '../visual/_serve.mjs';
import { llvmpipeChromium, localChromium, softwareLaunch } from '../visual/local-eyes.mjs';
import { grabInit } from '../visual/_grab.mjs';

const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('size', '640x400').split('x').map(Number);
const clip = Number(arg('clip', 0)), fps = Number(arg('fps', 30));
const at = clip ? Array.from({ length: Math.round(clip * fps) }, (_, i) => Math.round((i * 1000) / fps)) : arg('at', '0,50,100,150,220,320,450,600,900').split(',').map(Number);
const cols = Number(arg('cols', 3));
const out = arg('out', clip ? '/tmp/film.mp4' : '/tmp/film.jpg');

let server = null, browser = null, code = 0;
try {
  let url = arg('url');
  if (!url) { server = serveVite(Number(arg('port', 4392))); await server.waitReady(); url = server.url; }
  const renderer = arg('renderer', 'webgl');
  let launch = { args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  if (renderer === 'webgpu' || !existsSync(chromium.executablePath())) {
    const bin = localChromium(), mesa = renderer === 'webgpu' && llvmpipeChromium(bin);
    launch = softwareLaunch(mesa || bin, renderer, mesa ? 'llvmpipe' : 'swiftshader');
  }
  browser = await chromium.launch(launch);
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { code = 1; console.error(`page error: ${(e.stack || e.message).slice(0, 700)}`); });
  if (renderer === 'webgpu') await page.addInitScript(grabInit); // its canvas reads black by toDataURL
  await page.addInitScript(installSteppedClock);
  await page.addInitScript(() => { performance.setResourceTimingBufferSize(5000); window.__e2eLean = 'blind'; });
  if (!arg('opening')) await page.addInitScript(() => localStorage.setItem('crafty_onboarded', '1'));
  await page.goto(`${url}/?renderer=${renderer}&seed=1${arg('query', '')}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore?.getState()) && window.__craftyTest?.ready?.(), null, { timeout: 90000, polling: 200 });
  await page.evaluate((q) => { window.__craftyTest.call('setQualityTier', q); }, arg('tier', 'low'));
  await page.waitForFunction(() => {
    window.__craftyTest.call('forcePlay');
    const b = window.useGameStore.getState().playerRigidBodyRef?.current?.translation();
    return b && b.y < 100 && b.y > 20;
  }, null, { timeout: 60000, polling: 200 });
  const shots = arg('opening') ? await page.evaluate(async (o) => {
    const [{ makeBot }, { useGameStore }, { loadNight }] = await Promise.all(['/scripts/play/_bot.js', '/src/store/useGameStore.tsx', '/src/night/nightLoader.ts'].map((u) => import(u)));
    const S = () => useGameStore.getState();
    await loadNight();
    const clock = window.__clock;
    clock.take();
    document.documentElement.style.display = '';
    useGameStore.setState({ gameStarted: true });
    const bot = makeBot({ skill: o.skill, seed: o.seed });
    bot.mind.sight = 26;
    bot.mind.eager = true;
    const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const frames = [];
    let t = 0;
    for (const due of o.at) {
      for (; t < due; t += 33) { if (t > 700) bot.tick(performance.now(), 0.033); await clock.step(33); }
      window.__craftyTest.call('leanScene', { see: true });
      const step = window.__grabStep ? null : clock.step(17);
      t += 17;
      frames.push(step ? canvas.toDataURL('image/jpeg', 0.86) : await window.__grabStep(() => clock.step(17), 0.9));
      window.__craftyTest.call('leanScene', { blind: true });
      await step;
    }
    bot.release();
    return { frames, mobs: [], charge: 0, crates: S().inventory.blocks['Weapon Crate'] || 0 };
  }, { skill: arg('opening'), seed: Number(arg('seed', 1)), at }) : await page.evaluate(async (o) => {
    const [{ mobsQuery }, { useGameStore }, { ecs }, { GameMethods }, { setActive }] = await Promise.all(
      ['/src/ecs/world.ts', '/src/store/useGameStore.tsx', '/src/ecs/world.ts', '/src/GameMethods.ts', '/src/input/inputState.ts'].map((u) => {
        // The copy the game runs: a server that saw an edit serves it under ?t=, and the bare path would load a second one.
        const live = performance.getEntriesByType('resource').map((r) => r.name).findLast((n) => new URL(n).pathname === u);
        return import(live ?? u);
      }));
    const clock = window.__clock;
    clock.take();
    document.documentElement.style.display = '';
    const S = () => useGameStore.getState();
    const run = async (ms) => { for (let t = 0; t < ms; t += 33) await clock.step(33); };
    setActive(true);
    useGameStore.setState((s) => ({ equipment: { ...s.equipment, weapon: o.weapon ?? s.equipment.weapon }, hearthLit: true, hearthFlame: 1, ambientGroups: { place: () => null }, _spawnTime: 0, playerHealth: s.maxHealth }));
    if (o.hour !== null) window.__craftyTest.call('setTimeOfDay', o.hour / 24);
    for (const e of [...mobsQuery.entities]) if (!e.isStatic) ecs.remove(e);
    const rb = S().playerRigidBodyRef.current;
    // Open ground, away from the Hearth's walls.
    rb.setTranslation({ x: o.x, y: rb.translation().y + 6, z: o.z }, true);
    await run(1500);
    const cam = S().gameCamera;
    cam.rotation.order = 'YXZ';
    const yaw = o.yaw * Math.PI / 180;
    cam.rotation.set(o.look * Math.PI / 180, yaw, 0);
    const p = rb.translation();
    const mobs = o.group.map((type, i, all) => {
      const a = yaw + ((all.length > 1 ? i / (all.length - 1) - 0.5 : 0) * o.spread * Math.PI) / 180;
      const d = o.dist + (i % 2) * o.stagger;
      const id = S().spawnMob(p.x - Math.sin(a) * d, p.z - Math.cos(a) * d, type);
      return mobsQuery.entities.find((e) => e.id === id);
    }).filter(Boolean);
    for (const e of mobs) { e.rotation = yaw; e.speed = 0; if (o.health) e.health = o.health; } // they stand for their picture
    if (o.set) useGameStore.setState(o.set);
    await run(o.settle);
    cam.rotation.set(o.look * Math.PI / 180, yaw, 0);
    const press = (type) => (type === 'mousedown' ? S().pressPrimary(0, 'mouse') : S().releasePrimary('mouse'));
    if (o.act === 'light' || o.act === 'string') press('mousedown');
    else if (o.act === 'heavy') { press('mousedown'); await run(260); for (const e of mobs) { e.staggerUntil = 0; } await run(560); press('mouseup'); }
    else if (o.act !== 'none') await new (Object.getPrototypeOf(async () => {}).constructor)('S', 'store', 'methods', 'mobs', 'clock', o.act)(S, useGameStore, GameMethods, mobs, clock);
    if (o.act === 'light') press('mouseup');
    const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const frames = [];
    let t = 0, next = 0;
    for (const due of o.at) {
      while (t < due) {
        const dt = Math.min(16, due - t);
        await clock.step(dt);
        t += dt;
        if (o.act === 'string' && t > next) { next = t + 120; press('mouseup'); press('mousedown'); }
      }
      window.__craftyTest.call('leanScene', { see: true });
      const step = window.__grabStep ? null : clock.step(o.one);
      t += o.one;
      frames.push(step ? canvas.toDataURL('image/jpeg', 0.86) : await window.__grabStep(() => clock.step(o.one), 0.9));
      window.__craftyTest.call('leanScene', { blind: true });
      await step;
    }
    return { frames, mobs: mobs.map((e) => `${e.type} ${Math.round(e.health)}/${e.maxHealth} at ${[e.position.x - p.x, e.position.y - p.y, e.position.z - p.z].map((v) => v.toFixed(1))}`), charge: S().frostCharge };
  }, {
    one: clip ? 1000 / fps : 17, weapon: arg('weapon'), act: arg('do', 'light'), group: arg('group', 'zombie').split('+').filter(Boolean), dist: Number(arg('dist', 3)), spread: Number(arg('spread', 60)), stagger: Number(arg('stagger', 0.8)),
    look: Number(arg('look', -6)), yaw: Number(arg('yaw', 180)), x: Number(arg('x', 0)), z: Number(arg('z', 8)), hour: process.argv.includes('--night') ? 18 : arg('hour') && Number(arg('hour')), health: arg('health') && Number(arg('health')), at, settle: Number(arg('settle', 700)), set: arg('set') ? JSON.parse(arg('set')) : null,
  });
  if (clip) {
    const { spawnSync } = await import('node:child_process');
    const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'mjpeg', '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', out], { input: Buffer.concat(shots.frames.map((f) => Buffer.from(f.split(',')[1], 'base64'))) });
    if (made.status) throw new Error(`ffmpeg: ${made.stderr}`);
    console.log(JSON.stringify({ out, mobs: shots.mobs, charge: shots.charge }));
  } else {
  // The sheet, laid out by the browser itself.
  const sheet = await browser.newPage({ viewport: { width: W * cols, height: H * Math.ceil(at.length / cols) } });
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${W}px)">${shots.frames.map((f, i) => `<div style="position:relative;height:${H}px"><img src="${f}" width="${W}" height="${H}"><b style="position:absolute;left:8px;top:6px;font:16px sans-serif;color:#fff;text-shadow:0 0 4px #000">${at[i]} ms</b></div>`).join('')}</body>`);
  await sheet.screenshot({ path: out, type: 'jpeg', quality: 84 });
  console.log(JSON.stringify({ out, mobs: shots.mobs, charge: shots.charge }));
  }
} catch (e) { console.error(e); code = 1; } finally {
  await browser?.close().catch(() => {});
  await server?.shutdown();
}
process.exit(code);
