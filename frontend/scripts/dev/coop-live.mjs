#!/usr/bin/env node
/**
 * Two friends on the live site from two machines: whether the invite service and a straight link between two networks work
 * where players are. .github/workflows/coop.yml runs it, one job a side.
 *
 *   node scripts/dev/coop-live.mjs host   opens a world, puts its code at refs/coop-code/$GITHUB_RUN_ID, lets the first
 *                                         friend in and waits until they stand in it
 *   node scripts/dev/coop-live.mjs join   finds the code there, knocks and plays
 *   node scripts/dev/coop-live.mjs nat    says only what kind of network this machine is on
 *
 * COOP_SITE names another site; COOP_SHOTS keeps pictures.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const SITE = process.env.COOP_SITE || 'https://crafty-game.vercel.app';
const REF = `refs/coop-code/${process.env.GITHUB_RUN_ID || 'local'}`;
const SHOTS = process.env.COOP_SHOTS;
const side = process.argv[2];
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const gpu = process.platform === 'darwin';
const browser = await chromium.launch({ channel: 'chromium', args: gpu ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) console.log(`[${side}] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => console.log(`[${side}] pageerror ${e.message}`));
  const see = (id, ms) => page.getByTestId(id).first().waitFor({ state: 'visible', timeout: ms });
  const shot = async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/live-${name}.png` }); } };
  const play = () => page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().click({ timeout: 90000 });

  // Whether friends can reach this machine: a network that shows every server another port lets nobody in without a relay.
  await page.goto(`${SITE}/api/coop`);
  console.log(`[${side}] network:`, await page.evaluate(async () => {
    const { iceServers } = await (await fetch('/api/coop')).json();
    const pc = new RTCPeerConnection({ iceServers });
    pc.createDataChannel('x');
    const found = [];
    const done = new Promise((ok) => { pc.onicecandidate = (e) => { if (!e.candidate) ok(); else found.push(e.candidate); }; setTimeout(ok, 6000); });
    await pc.setLocalDescription(await pc.createOffer());
    await done;
    pc.close();
    const outside = found.filter((c) => c.type === 'srflx').map((c) => ({ from: c.relatedPort, to: c.port, six: c.address.includes(':') }));
    const ports = Map.groupBy(outside, (c) => `${c.from}`);
    return JSON.stringify({ kinds: found.map((c) => c.type), servers: iceServers.flatMap((s) => s.urls).length, strict: [...ports.values()].some((l) => new Set(l.map((c) => c.to)).size > 1), ports: outside.map((c) => `${c.from}>${c.to}`) });
  }));
  if (side === 'nat') process.exit(0);
  if (side === 'host') {
    await page.goto(`${SITE}/?coop`);
    await page.getByTestId('title-friends').click({ timeout: 60000 });
    await page.getByTestId('coop-open').click();
    const code = await page.getByTestId('coop-code').textContent({ timeout: 30000 });
    await page.getByTestId('coop-panel').getByRole('button', { name: 'Close', exact: true }).click();
    await play();
    const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { input: code.trim(), encoding: 'utf8' }).trim();
    git('push', '-f', 'origin', `${blob}:${REF}`);
    console.log('the world is open');
    await see('coop-knock', 6 * 60000);
    await page.keyboard.press('KeyO'); // the mouse is the game's while it plays
  } else {
    let code = null;
    for (let i = 0; i < 60 && !code; i++) {
      try { git('fetch', '-q', 'origin', REF); code = git('cat-file', '-p', 'FETCH_HEAD'); } catch { await sleep(5000); }
    }
    if (!code) throw new Error('no world was opened');
    await page.goto(`${SITE}/?join=${code}`);
    await page.getByTestId('join-knock').click({ timeout: 60000 });
    await play().catch(async (e) => { await shot(`${side}-stuck`); throw new Error(`never got in: ${await page.getByTestId('join-problem').textContent({ timeout: 1000 }).catch(() => '') || await page.locator('body').innerText()}`, { cause: e }); });
  }
  await page.waitForFunction(() => /\w/.test(document.querySelector('[data-testid="coop-party"]')?.innerText ?? ''), null, { timeout: 3 * 60000 });
  await sleep(6000);
  await shot(side);
  console.log(`[${side}] beside: ${await page.getByTestId('coop-party').innerText()}`);
  await sleep(side === 'host' ? 25000 : 5000);
} finally {
  await browser.close();
  if (side === 'host') try { git('push', 'origin', `:${REF}`); } catch { /* never put there */ }
}
