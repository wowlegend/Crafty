#!/usr/bin/env node
/**
 * run.mjs: the robot in the corners of the game. The journey (tests/robot/run.mjs) goes the way a player goes; this plays hundreds of short scenes that no
 * journey comes by, each from a start made for it, in the build players get: a rune against the dragon, a relic in a beast's body, a controller at
 * the forge. A scene that goes wrong is played again on a page of its own: what is wrong twice is the game's or the scene's (BAD), and what was wrong once
 * came of what was played before it (ODD).
 *
 *   npm run build && node tests/robot/corners/run.mjs --area powers --hands keys      all of one area by keys and a mouse; touch, phone (a low screen) or pad
 *   --check: only whether the scenes make a script a page can run, with no browser
 *   --query road=1: with this on the page's address too, for a piece behind a flag
 *   --area all   --only powers-storm-step,arms-lodestone   --part 2/3 (every third scene)   --out robot-out/corners-powers-keys   --build-dir build
 *
 * Exit 0 all as it should be, 1 something was BAD, 2 it could not start.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { softCard, takeSoftCard } from '../../_support/softCard.js';
import { bundleRobot, eyes, openPage, serve } from '../run.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
/** Any save opens the first page: every scene brings its own start. */
const FIRST = JSON.parse(readFileSync(join(ROOT, 'tests/saves/2026-12-23-pup-and-glider.json'), 'utf8'));

const area = arg('area', 'all'), hands = arg('hands', 'keys'), only = arg('only')?.split(',').map((s) => s.trim());
const [nth, of] = (arg('part', '1/1')).split('/').map(Number), out = resolve(ROOT, arg('out', `robot-out/corners-${area}-${hands}`));
const CI = !!process.env.GITHUB_ACTIONS;
const line = (kind, title, text) => (CI ? `::${kind} title=${title.replaceAll('%', '%25').replaceAll(',', '%2C').replaceAll(':', '%3A')}::${text.replaceAll('%', '%25').replaceAll('\n', '%0A')}` : `       ${text}`);

mkdirSync(out, { recursive: true });
const code = await bundleRobot('page/corners.js');
// It would stop before the first scene, in a page that has no `process`.
if (code.includes('process.env')) { console.error('a scene, or something it imports of the game, brings React or the store with it: take the plain module under that one'); process.exit(2); }
if (process.argv.includes('--check')) { console.log(`the robot's script is whole, ${Math.round(code.length / 1024)} KB`); process.exit(0); }
const server = await serve(resolve(ROOT, arg('build-dir', 'build')));
const soft = softCard(eyes()), errors = [], results = [];
let browser, page, first = null, opened_ = null, left = null; // `left`: what a scene said before the press that opened the page anew

/** What storage holds of `save`, as the game keeps a world. */
function stored(save) {
  const { id, name, created_at, is_owner, saved_at, ...data } = save, entry = { id, name, created_at, is_owner, saved_at };
  return [['crafty_world_saves', JSON.stringify([entry])], [`crafty_world_save_${id}`, JSON.stringify(data)], ['crafty_active_world', id]];
}
async function newPage() {
  await page?.context().close().catch(() => {});
  ({ page } = opened_ = await openPage(browser, hands));
  page.on('pageerror', (e) => { errors.push(`${e.message.slice(0, 300)} ${(e.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim()).join(' < ')}`); });
  await page.addInitScript(takeSoftCard);
  await page.addInitScript(code);
  await page.exposeFunction('__robotPicture', async (name) => {
    const file = join(out, `${name.replace(/\W+/g, '-')}-${hands}.jpg`);
    try {
      await page.evaluate(async () => { window.__robot.blind(false); await window.__robot.step(2); });
      await page.screenshot({ path: file, type: 'jpeg', quality: 70, scale: 'css', timeout: 240_000 });
    } catch (e) { console.error(`  no picture ${name}: ${e.message.split('\n')[0]}`); }
    await page.evaluate(() => window.__robot.blind(true)).catch(() => {});
    return file;
  });
  await lend();
}
/** What a scene may ask of the browser itself (tools.js: turn, size, otherTab, leaves). */
async function lend() {
  const { held, safe, up, upright, edges } = opened_, own = page;
  left = null;
  const size = async (width, height) => {
    await own.setViewportSize({ width, height });
    for (let i = 0; i < 40 && await own.evaluate(() => innerWidth) !== width; i++) await new Promise((ok) => { setTimeout(ok, 50); });
  };
  await own.exposeFunction('__cornersSize', size);
  await own.exposeFunction('__cornersTurn', async (way) => {
    const { width, height } = held.viewport, tall = way === 'upright';
    if (safe) await edges(tall ? upright ?? safe : safe);
    await size(...(tall ? [up?.width ?? height, up?.height ?? width] : [width, height]));
  });
  await own.exposeFunction('__cornersTab', async (entries) => {
    const tab = await own.context().newPage();
    try { await tab.goto(`${server.url}/nothing.txt`); await tab.evaluate((all) => { for (const [k, v] of all) localStorage.setItem(k, v); }, entries); } finally { await tab.close(); }
  });
  await own.exposeFunction('__cornersLeaves', (r) => { left = r; });
}
/** The screen as this player holds it, whatever the scene before turned. */
async function asHeld() {
  const { held, safe, edges } = opened_, now = page.viewportSize();
  if (now?.width === held.viewport.width && now.height === held.viewport.height) return;
  if (safe) await edges(safe);
  await page.setViewportSize(held.viewport);
}
async function title(stays = false) {
  await page.waitForFunction(() => { const s = window.useGameStore?.getState(); return s?.isSpawnChunkLoaded && s.worldDrawn && s.playerRigidBodyRef?.current; }, null, { timeout: 120_000, polling: 250 });
  await page.evaluate((o) => { window.__robot.begin(o); window.__robot.blind(true); }, { hands: hands === 'phone' ? 'touch' : hands, skill: 'skilled', seed: 1 });
  if (stays) return;
  const r = await page.evaluate(() => window.__robot.play('title'));
  if (r.error) throw new Error(`the title: ${r.error}`);
}
/** The game opened anew on what `entries` say lies in storage. */
async function openOn(entries) {
  await page.goto(`${server.url}/nothing.txt`); // a page of the same site without the game, which would save over it
  await page.evaluate((all) => { localStorage.clear(); for (const [k, v] of all) localStorage.setItem(k, v); }, entries);
  await page.goto(`${server.url}/?seed=1${arg('query') ? `&${arg('query')}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await title();
}
const within = (s, what, work) => { let timer; return Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`the page stopped answering during ${what}`)), s * 1000); })]).finally(() => clearTimeout(timer)); };

/** What each scene's own page is opened on. */
const starts = new Map();
/** One scene from its start to its end; with `opened`, on a page of its own. */
async function play(s, opened) {
  if (opened) {
    const entries = starts.get(s.id) ?? await page.evaluate((id) => window.__corners.kept(id), s.id).catch(() => null) ?? first; // a scene that left its page cannot be asked again
    starts.set(s.id, entries);
    await newPage(); await openOn(entries);
  }
  await asHeld();
  errors.splice(0);
  left = null;
  let r = await within(s.limit + 60, s.id, page.evaluate(([id, o]) => window.__corners.play(id, o), [s.id, opened])).catch((e) => { if (left) return left; throw e; });
  if (s.reload && !r.bad.length) {
    if (!r.gone) await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 });
    // What `after` may leave in its turn (t.leaves), `last` sees.
    for (const part of ['after', 'last']) {
      await title(/title/.test(s.reload));
      left = null;
      const next = await within(s.limit + 60, s.id, page.evaluate(([id, was, of]) => window.__corners[of](id, was), [s.id, r.out, part])).catch((e) => { if (left) return left; throw e; });
      r = { ...next, notes: [...r.notes, ...next.notes], game: r.game + next.game, real: r.real + next.real };
      if (!next.gone || next.bad.length) break;
    }
  }
  for (const e of errors.splice(0)) r.bad.push(`the page threw: ${e}`);
  return r;
}
/** As above, and a page that died of it is a fault of the scene, with a new page after. */
async function tried(s, opened) {
  try { return await play(s, opened); } catch (e) {
    const r = { bad: [e.message], notes: [], out: null, game: 0, real: 0 };
    try { await newPage(); await openOn(first); } catch (x) { r.bad.push(`and no new page would open: ${x.message}`); r.dead = true; }
    return r;
  }
}

let code_ = 0;
try {
  browser = await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  first = stored(FIRST);
  await newPage();
  await openOn(first);
  const all = await page.evaluate(([a, h]) => window.__corners.list(a, h), [area, hands === 'phone' ? 'touch' : hands]);
  const scenes = all.filter((s, i) => (only ? only.some((o) => s.id === o || (o.endsWith('*') && s.id.startsWith(o.slice(0, -1)))) : i % of === nth - 1));
  if (!scenes.length) { console.error(`no scene of "${only ?? area}" for ${hands}`); code_ = 2; }
  const began = Date.now();
  for (const s of scenes) {
    let r = await tried(s, s.page || s.reload), was = null; // what is saved as the page closes is the world the page was opened on
    if (r.bad.length && !r.dead) { was = r; r = await tried(s, true); }
    const word = !r.bad.length ? (was ? 'ODD ' : 'ok  ') : s.known ? 'KNOWN' : 'BAD ';
    results.push({ ...s, word: word.trim(), ...r, ...(was && { first: was.bad }) });
    console.log(`${word} ${s.id} (${r.game.toFixed(0)} s in ${r.real.toFixed(0)}) ${s.does}${r.out ? ` ${JSON.stringify(r.out).slice(0, 400)}` : ''}`);
    for (const n of r.notes) console.log(`       ${n}`);
    for (const b of word === 'ODD ' ? was.bad : r.bad) console.log(line(word === 'BAD ' ? 'error' : 'warning', `${s.id} (${hands})`, b));
    if (word.trim() === 'KNOWN') console.log(`       known: ${s.known}`);
    if (s.known && !r.bad.length) console.log(line('warning', `${s.id} (${hands})`, `what was known to be wrong is right now: "${s.known}" can go`));
    if (r.dead) break;
  }
  const n = (w) => results.filter((r) => r.word === w).length;
  console.log(`\ncorners of ${area} (${hands}): ${n('ok')} of ${scenes.length} as they should be, ${n('BAD')} bad, ${n('KNOWN')} known, ${n('ODD')} wrong once, in ${((Date.now() - began) / 60_000).toFixed(1)} min`);
  if (n('BAD')) code_ = 1;
} catch (e) { console.error(e.stack ?? e.message); code_ = 2; } finally {
  await browser?.close().catch(() => {});
  server.close();
}
writeFileSync(join(out, `result-${hands}.json`), JSON.stringify({ area, hands, results }, null, 1));
process.exit(code_);
