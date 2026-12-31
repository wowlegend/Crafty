#!/usr/bin/env node
/**
 * together.mjs: several robots in one world, each in a browser context of its own that shares nothing with the others, over the game's own link. The first opens
 * the world from the title and lets the others in; then all of them play the same leg (tests/robot/legs/hold.js), and none runs ahead of the rest by more
 * than a quarter of a second of the game.
 *
 *   npm run build && node tests/robot/together.mjs --players 3 --nights 4
 *   node tests/robot/together.mjs --players 2 --at https://crafty.neondrop.gg --hands keys,phone     the game where players are
 *   options: --leg "hold the night"   --skill steady|skilled   --pictures every|last|none   --out robot-out/together   --build-dir build
 *
 * Exit 0 all of them got to the end and tell of the same nights, 1 not, 2 it could not start.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { softCard, takeSoftCard } from '../_support/softCard.js';
import { bundleRobot, eyes, openPage } from './run.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const many = Number(arg('players', 3)), nights = Number(arg('nights', 3)), leg = arg('leg', 'hold the night'), skill = arg('skill', 'steady'), pictures = arg('pictures', 'last');
const out = resolve(ROOT, arg('out', 'robot-out/together')), CARD = process.env.ROBOT_CARD === '1';
const HANDS = arg('hands')?.split(',') ?? ['keys', 'touch', 'keys', 'phone', 'pad'], NAMES = ['host', 'second', 'third', 'fourth', 'fifth'];
/** So many steps are gone between two looks at the others, and nobody is further ahead of the last than this. */
const LOOK = 4, AHEAD = 8;

mkdirSync(out, { recursive: true });
const code = await bundleRobot(), soft = CARD ? { args: ['--mute-audio'] } : softCard(eyes());
const server = arg('at') ? null : await preview({ root: ROOT, logLevel: 'error', preview: { port: 0, strictPort: false, host: '127.0.0.1' }, build: { outDir: arg('build-dir', 'build') } });
const url = (arg('at') ?? server.resolvedUrls.local[0]).replace(/\/$/, '');
const t0 = Date.now(), say = (who, text) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${who.padEnd(6)} ${text}`);
const robots = [], went = [], waits = [];
/** Whoever waits goes on once the last has come near enough. */
const wake = () => { const last = Math.min(...went.filter((n) => n !== null)); for (const w of waits.splice(0)) if (w.n - last <= AHEAD) w.go(); else waits.push(w); };
let browser, bad = 0;

async function robot(i, hands) {
  const { page } = await openPage(browser, hands), name = NAMES[i], r = { i, name, hands: hands === 'phone' ? 'touch' : hands, page, errors: [] };
  page.on('pageerror', (e) => { r.errors.push(e.message); say(name, `page error: ${e.message.slice(0, 300)}\n${(e.stack ?? '').split('\n').slice(1, 5).join('\n')}`); });
  page.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) say(name, m.text().slice(0, 240)); });
  if (!CARD) await page.addInitScript(takeSoftCard); else await page.addInitScript(() => { window.__robotSees = true; });
  await page.addInitScript(code);
  await page.addInitScript(({ who, nights: n }) => { window.__robotHold = { who, nights: n }; }, { who: i, nights });
  await page.exposeFunction('__robotBeside', (n) => new Promise((go) => { went[i] = n; waits.push({ n, go }); wake(); }));
  await page.exposeFunction('__robotPicture', async (what) => { if (pictures === 'every') await shoot(r, what); });
  robots[i] = r;
  return r;
}
async function shoot({ page, name }, what) {
  try {
    await page.evaluate(async () => { window.__robot.blind(false); await window.__clock.step(33); await window.__clock.step(33); });
    await page.screenshot({ path: join(out, `${what.replace(/\W+/g, '-')}-${name}.jpg`), type: 'jpeg', quality: 72, scale: 'css', timeout: 120_000 });
    if (!CARD) await page.evaluate(() => window.__robot.blind(true));
  } catch (e) { say(name, `no picture: ${e.message.split('\n')[0]}`); }
}
const opened = (page) => page.waitForFunction(() => { const s = window.useGameStore?.getState(); return s?.isSpawnChunkLoaded && s.worldDrawn && s.playerRigidBodyRef?.current; }, null, { timeout: 180_000, polling: 500 });
/** The robot has the clock, and is told every few steps how far the others are, once `beside` is on. */
const begin = ({ page, hands, i }) => page.evaluate(({ o, look, blind }) => {
  window.__robot.begin(o); window.__robot.blind(blind);
  const { step } = window.__clock;
  let n = 0;
  window.__clock.step = async (ms) => { await step(ms); if (window.__beside && (n += 1) % look === 0) await window.__robotBeside(n); };
}, { o: { hands, skill, seed: i + 1 }, look: LOOK, blind: !CARD });
/** So long as `done` does not hold, the page goes on at the pace of our own clock. */
async function idle(page, done, seconds, what) {
  for (let k = 0; k < seconds * 4; k++) { if (await done()) return; await page.evaluate(() => window.__robot.step(4)); await new Promise((ok) => { setTimeout(ok, 120); }); }
  throw new Error(`waited ${seconds} s for ${what}`);
}

try {
  browser = await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const host = await robot(0, HANDS[0]);
  // From the front page, as two who mean to play would: one press, and the invite is there to send.
  await host.page.goto(`${url}/?${arg('query', '')}`, { waitUntil: 'domcontentloaded' });
  await opened(host.page);
  await host.page.getByTestId('title-hold').click({ timeout: 60_000 });
  await host.page.waitForFunction(() => /\bhold\b/.test(location.search) && window.useGameStore, null, { timeout: 60_000 });
  await opened(host.page);
  await host.page.waitForFunction(() => /\w{4}/.test(document.querySelector('[data-testid="coop-code"]')?.textContent ?? ''), null, { timeout: 60_000 });
  await begin(host);
  const room = await host.page.evaluate(() => document.querySelector('[data-testid="coop-code"]').textContent.trim());
  say('host', 'the world is open');
  for (let i = 1; i < many; i++) {
    const guest = await robot(i, HANDS[i]);
    await guest.page.goto(`${url}/?join=${encodeURIComponent(room)}`, { waitUntil: 'domcontentloaded' });
    await guest.page.getByTestId('join-knock').click({ timeout: 60_000 });
    await idle(host.page, () => host.page.evaluate(() => { const b = document.querySelector('[data-testid="coop-let-in"]'); b?.click(); return !!b; }), 60, `${guest.name} at the door`);
    say('host', `lets ${guest.name} in`);
    let up = false;
    const ready = opened(guest.page).then(() => { up = true; });
    await idle(host.page, async () => up, 240, `${guest.name} to have the world`);
    await ready; await begin(guest);
    say(guest.name, `is in: ${JSON.stringify(await guest.page.evaluate(() => { const s = window.useGameStore.getState(); return { land: s.worldSeed, vigil: s.vigil }; }))}`);
  }
  if (await host.page.evaluate(() => !!document.querySelector('[data-testid="coop-panel"]'))) await host.page.evaluate(() => { document.querySelector('[data-testid="coop-panel"] button[aria-label="Close"], [data-testid="coop-panel"] [data-testid$="-close"]')?.click(); return window.__robot.step(12); });
  for (const r of robots) { went[r.i] = 0; await r.page.evaluate(() => { window.__beside = true; }); }
  const pulse = setInterval(() => { for (const r of robots) r.page.evaluate(() => window.__robot.pulse()).then((s) => say(r.name, `... ${s.slice(0, 330)}`), () => {}); }, 60_000);
  const results = await Promise.all(robots.map(async (r) => {
    const o = await r.page.evaluate((n) => window.__robot.play(n), leg).catch((e) => ({ ok: false, error: e.message, said: [], out: null }));
    // The others go on without whoever is through or has stopped, and the page itself goes on being there for them.
    went[r.i] = null; wake();
    await r.page.evaluate(() => { window.__beside = false; }).catch(() => {});
    for (const s of o.said) say(r.name, `  ${s}`);
    say(r.name, `${o.ok ? 'ok  ' : 'STOP'} ${o.ok ? '' : o.error} ${JSON.stringify(o.out)} ${JSON.stringify(o.did)} (${o.game?.toFixed(0)} s played in ${o.real?.toFixed(0)} s)`);
    if (!o.ok || pictures !== 'none') await shoot(r, o.ok ? 'end' : 'stopped');
    if (!o.ok || r.errors.length) bad += 1;
    return o;
  }));
  clearInterval(pulse);
  const held = await Promise.all(robots.map((r) => r.page.evaluate(() => window.useGameStore.getState().vigil?.best)));
  if (new Set(held).size > 1) { bad += 1; console.log(`STOP the players do not agree on the nights that were held: ${held}`); }
  writeFileSync(join(out, 'result.json'), JSON.stringify(results.map((o, i) => ({ who: NAMES[i], ...o })), null, 1));
  console.log(`\n${many} robots together: ${many - bad} went to the end; nights held, at best ${held[0]}`);
} catch (e) {
  console.log(`STOP ${e.stack}`); bad = 2;
  for (const r of robots) await shoot(r, 'stopped');
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}
process.exit(bad ? 1 : 0);
