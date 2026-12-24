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
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const SITE = process.env.COOP_SITE || 'https://crafty-game.vercel.app';
const REF = `refs/coop-code/${process.env.GITHUB_RUN_ID || 'local'}`;
const SHOTS = process.env.COOP_SHOTS;
const side = process.argv[2];
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const gpu = process.platform === 'darwin';
const browser = await chromium.launch(gpu ? { channel: 'chromium', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } : softCard());
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  if (!gpu) { await page.addInitScript(takeSoftCard); await page.addInitScript(noPicture); }
  page.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) console.log(`[${side}] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => console.log(`[${side}] pageerror ${e.message}`));
  const see = (id, ms) => page.getByTestId(id).first().waitFor({ state: 'visible', timeout: ms });
  const shot = async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/live-${name}.png` }); } };
  const play = () => page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().click({ timeout: 90000 });

  // How every link the game makes is getting on, once a second: a link that failed is closed, and has nothing left to tell.
  await page.addInitScript(() => {
    const Real = window.RTCPeerConnection;
    window.__links = [];
    window.RTCPeerConnection = class extends Real {
      constructor(...a) {
        super(...a);
        const told = window.__links[window.__links.length] = { state: 'new' };
        setInterval(async () => {
          if (this.connectionState === 'closed') return;
          const all = [...(await this.getStats()).values()];
          const kind = (id) => { const c = all.find((r) => r.id === id); return `${c?.candidateType}${c?.address?.includes(':') ? '6' : ''}`; };
          told.state = this.connectionState;
          told.pairs = all.filter((r) => r.type === 'candidate-pair').map((r) => `${kind(r.localCandidateId)}>${kind(r.remoteCandidateId)} ${r.state} asked ${r.requestsSent} answered ${r.responsesReceived} heard ${r.requestsReceived}`);
        }, 1000);
      }
    };
  });
  const told = async () => console.log(`[${side}] links:`, await page.evaluate(() => JSON.stringify(window.__links)).catch(String));

  // What the network outside makes of this machine: one port for every server lets friends in, a new one for each does not.
  await page.goto(`${SITE}/api/coop`);
  console.log(`[${side}] network:`, await page.evaluate(async () => {
    const { iceServers } = await (await fetch('/api/coop')).json();
    const urls = iceServers.flatMap((s) => s.urls);
    const seen = async (list) => {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: list }] });
      pc.createDataChannel('x');
      const found = [];
      const done = new Promise((ok) => { pc.onicecandidate = (e) => { if (!e.candidate) ok(); else if (e.candidate.type === 'srflx') found.push(`${e.candidate.url} saw port ${e.candidate.port}`); }; setTimeout(ok, 6000); });
      await pc.setLocalDescription(await pc.createOffer());
      await done;
      pc.close();
      return found;
    };
    return JSON.stringify({ alone: await Promise.all(urls.map((u) => seen([u]))), together: await seen(urls) });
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
    for (let i = 0; i < 300 && !code; i++) {
      try { git('fetch', '-q', 'origin', REF); code = git('cat-file', '-p', 'FETCH_HEAD'); } catch { await sleep(5000); }
    }
    if (!code) throw new Error('no world was opened');
    await page.goto(`${SITE}/?join=${code}`);
    await page.getByTestId('join-knock').click({ timeout: 60000 });
    await play().catch(async (e) => { await told(); await shot(`${side}-stuck`); throw new Error(`never got in: ${await page.getByTestId('join-problem').textContent({ timeout: 1000 }).catch(() => '') || await page.locator('body').innerText()}`, { cause: e }); });
  }
  const beside = page.waitForFunction(() => document.querySelector('[data-testid="coop-party"]')?.innerText.trim(), null, { timeout: 150000 });
  beside.catch(() => {}); // awaited below, after the links have told
  await sleep(15000);
  await told();
  const who = await (await beside).jsonValue(); // kept: the host may be gone by now, and their name with them
  await sleep(6000);
  await shot(side);
  console.log(`[${side}] beside: ${who}`);
  // The friend sees the host before their own world is built, and the host sees them after: they stay until it is over.
  if (side === 'host') await sleep(8000);
  else await see('coop-ended', 120000);
} finally {
  await browser.close();
  if (side === 'host') try { git('push', 'origin', `:${REF}`); } catch { /* never put there */ }
}
