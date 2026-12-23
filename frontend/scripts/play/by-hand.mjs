#!/usr/bin/env node
/**
 * by-hand.mjs: someone who has never seen Crafty plays it from the screen alone. They get a picture, say what their hands
 * do, and get the next picture; the game's clock stands still while they look. Nothing else of the game is told to them.
 *
 * The browser runs on GitHub (.github/workflows/by-hand.yml, on a pull request labelled `by-hand`), because a cloud session
 * has none. The player's lines go up unseen at the end of the pull request's own description, and each picture comes back
 * on a ref. The player's own end, from the session:
 *   node scripts/play/by-hand.mjs do --pr 270 "hold W 2" "look left 40 + hold W 1"     prints the picture's path
 *   node scripts/play/by-hand.mjs do --pr 270                                          only looks
 * What a line can say: tests/robot/page/byHand.js. `end` ends the game.
 *
 * What goes to the player: the goal ("survive the first night"), these lines, and the pictures. What comes back: where they
 * did not know what to do, what they misread, and what they never found.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const REPO = 'wowlegend/Crafty';
const MARK = /\n*<!-- by-hand (.*) -->/;
const refOf = (pr) => `refs/by-hand/${pr}`;
const read = (body) => { try { return JSON.parse(MARK.exec(body ?? '')[1]); } catch { return null; } };
/** The description with this turn at its end, or with none. */
const write = (body, turn) => (body ?? '').replace(MARK, '') + (turn ? `\n\n<!-- by-hand ${JSON.stringify(turn).replace(/--/g, '- -')} -->` : '');

/** The player's end: put the lines up, wait for the picture that answers them. */
async function act() {
  const pr = arg('pr'), at = process.argv.indexOf('--pr');
  const lines = process.argv.slice(3).filter((_, i) => i + 3 !== at && i + 3 !== at + 1);
  const gh = (...a) => JSON.parse(execFileSync('gh', ['api', ...a], { encoding: 'utf8' }));
  const { body } = gh(`repos/${REPO}/pulls/${pr}`);
  const n = (read(body)?.n ?? 0) + 1;
  gh('-X', 'PATCH', `repos/${REPO}/pulls/${pr}`, '-f', `body=${write(body, { n, lines })}`);
  if (lines.includes('end')) return void console.log('the game is over');
  for (let i = 0; i < 120; i++) {
    await sleep(1500);
    let said;
    try { git('fetch', '-q', 'origin', `+${refOf(pr)}:${refOf(pr)}`); said = JSON.parse(git('log', '-1', '--format=%B', refOf(pr))); } catch { continue; }
    if (said.n !== n) continue;
    const file = join(tmpdir(), `by-hand-${pr}-${n}.jpg`);
    writeFileSync(file, execFileSync('git', ['show', `${refOf(pr)}:frame.jpg`], { cwd: ROOT, maxBuffer: 1 << 26 }));
    console.log(`${file}${said.wrong ? `\nnot done: ${said.wrong}` : ''}`);
    return;
  }
  console.log('no picture came in three minutes: is the by-hand workflow still running?');
  process.exitCode = 1;
}

/** The game's end, on the runner. */
async function host() {
  const { chromium } = await import('@playwright/test');
  const { bundleRobot, serve } = await import('../../tests/robot/run.mjs');
  const pr = arg('pr'), hands = arg('hands', 'keys'), until = Date.now() + Number(arg('minutes', 100)) * 60000;
  const code = await bundleRobot();
  const server = await serve(resolve(ROOT, 'build'));
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const out = join(ROOT, 'by-hand-out');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  let etag = '', done = 0;
  const turn = async () => {
    const r = await fetch(`https://api.github.com/repos/${REPO}/pulls/${pr}`, { headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, 'if-none-match': etag, 'user-agent': 'crafty-by-hand' } });
    if (r.status !== 200) return null; // 304: nothing new, and not counted against the limit
    etag = r.headers.get('etag') ?? '';
    return read((await r.json()).body); // only who may write to the repo, or opened this pull request in it, can change that
  };
  const publish = (page) => async (said) => {
    await page.screenshot({ path: join(out, 'frame.jpg'), type: 'jpeg', quality: 72, timeout: 90000 });
    const env = { ...process.env, GIT_DIR: git('rev-parse', '--absolute-git-dir'), GIT_INDEX_FILE: join(out, '.index') };
    const g = (...a) => execFileSync('git', a, { cwd: out, env, encoding: 'utf8' }).trim();
    g('read-tree', '--empty');
    g('--work-tree=.', 'add', '-f', 'frame.jpg');
    const commit = g('-c', 'user.name=by hand', '-c', 'user.email=actions@users.noreply.github.com', 'commit-tree', g('write-tree'), '-m', JSON.stringify(said));
    g('push', '--quiet', '--force', 'origin', `${commit}:${refOf(pr)}`);
  };
  try {
    const context = await browser.newContext(hands === 'touch' ? { viewport: { width: 1024, height: 700 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' } : { viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`page error: ${e.message}`));
    await page.addInitScript(code);
    await page.goto(`${server.url}/?renderer=webgl`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => ((s) => !!s?.isSpawnChunkLoaded && s.worldDrawn !== false)(window.useGameStore?.getState()), null, { timeout: 120000, polling: 250 });
    await page.evaluate((h) => { window.__robot.begin({ hands: h, skill: 'steady', seed: 1 }); }, hands);
    const show = publish(page);
    done = (await turn())?.n ?? 0; // whatever an earlier game was told
    await page.evaluate(() => window.__robot.step(4));
    await show({ n: done });
    console.log(`ready, after turn ${done}`);
    while (Date.now() < until) {
      const t = await turn();
      if (!t || t.n <= done) { await sleep(2000); continue; }
      done = t.n;
      if (t.lines.includes('end')) break;
      const wrong = [];
      await page.evaluate(() => window.__robot.blind(true));
      for (const line of t.lines) {
        const e = await page.evaluate((l) => window.__robot.byHand(l).then(() => null, (x) => x.message), line);
        if (e) wrong.push(`${line}: ${e.split(' | ')[0]}`);
      }
      await page.evaluate(async () => { window.__robot.blind(false); await window.__robot.step(2); });
      await show({ n: done, ...(wrong.length ? { wrong: wrong.join('; ') } : {}) });
      console.log(`${done}: ${t.lines.join(' | ')}${wrong.length ? `  WRONG ${wrong}` : ''}  ${await page.evaluate(() => window.__robot.pulse())}`);
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

await (process.argv[2] === 'do' ? act() : process.argv[2] === 'host' ? host() : Promise.reject(new Error('by-hand.mjs do | host: see the top of the file')));
process.exit(process.exitCode ?? 0);
