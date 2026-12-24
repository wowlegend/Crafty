#!/usr/bin/env node
/**
 * by-hand-here.mjs: scripts/play/by-hand.mjs with the browser on this machine, one process a player, so that several who have
 * never seen the game can play it at once from its pictures alone.
 *   node scripts/play/by-hand-here.mjs host --at /tmp/p1 --build-dir /tmp/look [--hands keys|touch|phone] [--seed 7]
 *        [--save tests/saves/x.json | --from after-leg.json] [--query "&flag=1"] [--size 960x540]
 *   node scripts/play/by-hand-here.mjs do --at /tmp/p1 "hold W 2" "strike"      prints the picture's path
 * What a line can say: tests/robot/page/byHand.js. `end` ends it. What the game held at each turn (level, place, what was gained) goes to log.jsonl
 * beside the pictures, for whoever set the player down there and not for them.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const AT = resolve(arg('at', '/tmp/by-hand'));
const file = (n) => join(AT, n);
const put = (name, data) => { writeFileSync(file(`${name}.part`), data); renameSync(file(`${name}.part`), file(name)); };
const get = (name) => { try { return JSON.parse(readFileSync(file(name), 'utf8')); } catch { return null; } };

async function act() {
  const at = process.argv.indexOf('--at');
  const lines = process.argv.slice(3).filter((_, i) => i + 3 !== at && i + 3 !== at + 1);
  const n = (get('turn.json')?.n ?? 0) + 1;
  put('turn.json', JSON.stringify({ n, lines }));
  if (lines.includes('end')) return void console.log('the game is over');
  for (let i = 0; i < 1100; i++) {
    await sleep(100);
    const said = get('said.json');
    if (said?.n !== n) continue;
    console.log(`${file(`${n}.jpg`)}${said.wrong ? `\nnot done: ${said.wrong}` : ''}`);
    return;
  }
  console.log('no picture yet: call again with no lines, to look');
  process.exitCode = 1;
}

/** IN THE PAGE: what the one who set the player down wants to know, and the player is not told. */
function held() {
  const s = window.useGameStore.getState(), p = window.__robot.at();
  return {
    t: Math.round(performance.now() / 1000), hp: Math.round(s.playerHealth ?? s.health ?? -1), level: s.level, coins: s.coins, x: Math.round(p?.x ?? 0), y: Math.round(p?.y ?? 0), z: Math.round(p?.z ?? 0),
    day: s.nightCount, alive: s.isAlive, story: s.questSpine, missions: Object.fromEntries(Object.entries(s.missions ?? {}).map(([k, v]) => [k, v?.done ? 'done' : v?.seen ? 'seen' : v?.heard ? 'heard' : ''])), boss: s.bossTier, blocks: s.worldBlocks?.size,
  };
}

/** IN THE PAGE: over this card the browser shows the game's canvas white, though the game draws it. So its picture is read back and laid just over it. */
async function under() {
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  document.getElementById('by-hand-picture')?.remove();
  if (!canvas) return 'no canvas';
  if (canvas.getContext('webgl2')) return null;
  let wrong = null;
  const src = await window.__grabStep(async () => { for (let i = 0; i < 8 && !window.__grabState.last; i++) await window.__robot.step(1); }, 0.9).catch((e) => { wrong = String(e); return null; });
  if (!src) return wrong ?? 'nothing drawn';
  const img = Object.assign(document.createElement('img'), { id: 'by-hand-picture', src });
  Object.assign(img.style, { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' });
  await img.decode();
  canvas.after(img);
  return null;
}

async function host() {
  const { chromium } = await import('@playwright/test');
  const { localChromium, llvmpipeChromium, softwareLaunch } = await import('../visual/local-eyes.mjs');
  const { grabInit } = await import('../visual/_grab.mjs');
  const { takeSoftCard } = await import('../../tests/_support/softCard.js');
  const { bundleRobot, openPage, serve } = await import('../../tests/robot/run.mjs');
  const hands = arg('hands', 'keys'), until = Date.now() + Number(arg('minutes', 300)) * 60000;
  mkdirSync(AT, { recursive: true });
  for (const f of ['turn.json', 'said.json']) rmSync(file(f), { force: true });
  const bin = localChromium(), fast = arg('driver') === 'swiftshader' ? null : llvmpipeChromium(bin);
  const code = await bundleRobot(), soft = softwareLaunch(fast ?? bin, fast ? 'llvmpipe' : 'swiftshader');
  const server = await serve(resolve(ROOT, arg('build-dir', 'build')));
  const browser = await chromium.launch({ ...soft, args: [...soft.args, '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const { page } = await openPage(browser, hands);
    const size = arg('size')?.split('x').map(Number);
    if (size) await page.setViewportSize({ width: size[0], height: size[1] });
    page.on('pageerror', (e) => { console.error(`page error: ${e.message}`); appendFileSync(file('log.jsonl'), `${JSON.stringify({ error: e.message })}\n`); });
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await page.addInitScript(takeSoftCard);
    if (fast) await page.addInitScript(grabInit);
    await page.addInitScript(code);
    if (fast) await page.addInitScript(() => { window.__robot.blind(false); }); // what is painted once, as the world opens, is painted
    const save = arg('save'), from = arg('from');
    if (from) await page.addInitScript((all) => { if (!localStorage.getItem('robot-save')) for (const [k, v] of [...all, ['robot-save', '1']]) localStorage.setItem(k, v); }, JSON.parse(readFileSync(resolve(from), 'utf8')));
    if (save) {
      const { id, name, created_at, is_owner, saved_at, ...data } = JSON.parse(readFileSync(resolve(save), 'utf8'));
      await page.addInitScript(({ id, entry, data }) => {
        if (localStorage.getItem('robot-save')) return;
        for (const [k, v] of Object.entries({ 'robot-save': 1, crafty_world_saves: [entry], [`crafty_world_save_${id}`]: data })) localStorage.setItem(k, JSON.stringify(v));
        localStorage.setItem('crafty_active_world', id);
      }, { id, entry: { id, name, created_at, is_owner, saved_at }, data });
    }
    await page.goto(`${server.url}/?${save || from ? '' : `seed=${arg('seed', 7)}`}${arg('query', '')}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.useGameStore?.getState().isSpawnChunkLoaded, null, { timeout: 180000, polling: 250 });
    await page.evaluate((h) => { window.__robot.begin({ hands: h, skill: 'steady', seed: 1 }); }, hands === 'phone' ? 'touch' : hands);
    const show = async (said) => {
      const unseen = fast ? await page.evaluate(under) : null;
      if (unseen) appendFileSync(file('log.jsonl'), `${JSON.stringify({ unseen })}\n`);
      await page.screenshot({ path: file(`${said.n}.jpg`), type: 'jpeg', quality: 70, scale: 'css', timeout: 180000 });
      appendFileSync(file('log.jsonl'), `${JSON.stringify({ ...said, ...await page.evaluate(held) })}\n`);
      put('said.json', JSON.stringify(said));
    };
    let done = 0;
    await page.evaluate(async () => { await window.__robot.step(4); window.__robot.blind(false); await window.__robot.step(2); });
    await show({ n: 0 });
    console.log('ready');
    while (Date.now() < until) {
      const t = get('turn.json');
      if (!t || t.n <= done) { await sleep(80); continue; }
      done = t.n;
      if (t.lines.includes('end')) break;
      const wrong = [];
      await page.evaluate(() => { document.getElementById('by-hand-picture')?.remove(); window.__robot.blind('what was drawn before'); });
      for (const line of t.lines) {
        const e = await page.evaluate((l) => window.__robot.byHand(l).then(() => null, (x) => x.message), line);
        if (e) wrong.push(`${line}: ${e.split(' | ')[0]}`);
      }
      await page.evaluate(async () => { window.__robot.blind(false); await window.__robot.step(2); });
      await show({ n: done, lines: t.lines, ...(wrong.length ? { wrong: wrong.join('; ') } : {}) });
    }
    writeFileSync(file('save.json'), JSON.stringify(await page.evaluate(async () => { window.__robot.blind(true); await window.__robot.step(300); return Object.entries({ ...localStorage }); })));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

await (process.argv[2] === 'do' ? act() : host());
process.exit(process.exitCode ?? 0);
