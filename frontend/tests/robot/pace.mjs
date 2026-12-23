#!/usr/bin/env node
/**
 * pace.mjs: is the game slower than it was? It plays the same minute in two builds, turn about on one machine, and compares
 * what a step costs: the page's own time, the draw calls and the triangles (tests/robot/page/pace.js). Two machines cannot be
 * compared and one hurried run says nothing; two builds beside each other can.
 *   node tests/robot/pace.mjs --was <build dir> --now <build dir> [--rounds 4]
 * Exit 1 when something costs over `LIMIT` times what it did. What the graphics card makes of it is perf.yml's.
 */
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { bundleRobot, serve } from './run.mjs';

const LIMIT = 1.3;
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const builds = { was: resolve(arg('was', 'build-was')), now: resolve(arg('now', 'build')) };
const code = await bundleRobot();
const got = { was: [], now: [] };
for (let round = 0; round < Number(arg('rounds', 4)); round++) {
  for (const name of round % 2 ? ['now', 'was'] : ['was', 'now']) {
    const server = await serve(builds[name]);
    const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
      await page.addInitScript(code);
      await page.goto(`${server.url}/?renderer=webgl&seed=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => window.useGameStore?.getState().isSpawnChunkLoaded && window.useGameStore.getState().playerRigidBodyRef?.current, null, { timeout: 120000, polling: 250 });
      await page.evaluate(() => { window.__robot.begin({ hands: 'keys', skill: 'steady', seed: 1 }); window.__robot.blind(true); });
      const in_ = await page.evaluate(() => window.__robot.play('title'));
      if (!in_.ok) throw new Error(`the ${name} build did not get past its title: ${in_.error}`);
      const r = await page.evaluate(() => window.__robot.pace());
      got[name].push(r);
      console.log(`${name} ${Object.entries(r).map(([k, v]) => `${k} ${v.ms.toFixed(1)} ms ${v.calls} calls ${(v.triangles / 1000).toFixed(0)}k`).join('  ')}`);
    } finally { await browser.close(); server.close(); }
  }
}
const slower = [];
for (const part of Object.keys(got.now[0])) {
  for (const [what, unit] of [['ms', 'ms a step'], ['calls', 'draw calls'], ['triangles', 'triangles']]) {
    const [was, now] = ['was', 'now'].map((n) => middle(got[n].map((r) => r[part][what])));
    const times = now / Math.max(was, 1e-6);
    console.log(`${part.padEnd(6)} ${unit.padEnd(11)} ${was.toFixed(1)} -> ${now.toFixed(1)}  ${times.toFixed(2)}x`);
    if (times > LIMIT) slower.push(`${part}: ${unit} ${times.toFixed(1)} times what they were`);
  }
}
console.log(slower.length ? `slower: ${slower.join('; ')}` : 'no slower');
process.exit(slower.length ? 1 : 0);
