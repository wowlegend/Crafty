#!/usr/bin/env node
/**
 * Whether the way round works on the live site, for friends whose networks will not link (cloud/pair.ts; at the old address api/_coop/relay.js).
 *
 *   node scripts/dev/coop-relay.mjs            two ends of the game's own link meet by the relay and talk: how many tries it
 *                                              took, how long a word takes there and back, and whether any was lost. Exit 0
 *                                              when they met. Needs no browser. Uses one of the day's shares.
 *   node scripts/dev/coop-relay.mjs --for=6    they talk for six minutes, which is past the life of one server.
 *   node scripts/dev/coop-relay.mjs --play     then two browsers meet with every straight way shut, so that only the relay can
 *                                              carry them (.github/workflows/coop.yml).
 *
 * COOP_SITE names another site, such as `npx wrangler dev` on this machine (cloud/worker.ts).
 */
import http from 'node:http';
import https from 'node:https';
import { WebSocket as Socket } from 'ws';

const SITE = process.env.COOP_SITE || 'https://crafty.neondrop.gg';
const MINUTES = Number(process.argv.find((a) => a.startsWith('--for='))?.slice(6) ?? 0);
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

async function ask(op, args) {
  const res = await fetch(`${SITE}/api/coop`, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE }, body: JSON.stringify({ op, ...args }) });
  const body = await res.json();
  if (!res.ok) throw new Error(`${op}: ${res.status} ${body.error}`);
  return body;
}

async function met() {
  const sdp = 'v=0\r\ns=relay check\r\n';
  const { code, secret } = await ask('open');
  const { ticket } = await ask('knock', { code, name: { first: 0, second: 0, colour: 0 }, offer: sdp });
  await ask('answer', { code, secret, slot: ticket.slot, id: ticket.id, sdp });
  await ask('close', { code, secret });

  let tries = 0;
  const began = Date.now();
  const { Agent } = SITE.startsWith('https') ? https : http;
  const agent = new Agent({ proxyEnv: process.env });
  globalThis.location = { origin: SITE };
  globalThis.WebSocket = class extends Socket {
    constructor(url) {
      super(url, { origin: SITE, agent });
      tries += 1;
      this.on('unexpected-response', (_, res) => { console.log('refused:', res.statusCode, res.headers['x-vercel-error'] ?? ''); this.terminate(); });
      this.on('error', (err) => console.log('socket:', err.message));
      this.on('close', (why, because) => console.log(`${Math.round((Date.now() - began) / 1000)} s, a socket closed:`, why, String(because)));
    }
  };
  const { relayLink } = await import('../../src/net/relay.ts');
  const sides = ['host', 'friend'].map((side) => ({ link: relayLink(code, ticket.id, side), words: [], states: 0, over: false }));
  for (const s of sides) Object.assign(s.link, { onMessage: (m) => { s.words.push(m.n); }, onFast: () => { s.states += 1; }, onClose: () => { s.over = true; } });
  const up = await Promise.race([Promise.all(sides.map((s) => s.link.open)).then(() => true), sleep(40_000).then(() => false)]);
  if (!up) {
    console.log(sides.some((s) => s.link.spent) ? 'SPENT: the relay\'s day is used up (SHARES_A_DAY in cloud/pair.ts), or could not be counted.' : 'NOT MET: the two never stood in one server.', `${tries} tries.`);
    return false;
  }
  console.log(`MET after ${Date.now() - began} ms and ${tries} sockets.`);
  let n = 0;
  for (const until = Date.now() + Math.max(12_000, MINUTES * 60_000); Date.now() < until && !sides.some((s) => s.over); n += 1) {
    for (const { link } of sides) { link.send({ t: 'n', n }); link.sendFast(new ArrayBuffer(200)); }
    await sleep(100);
    if (n % 600 === 599) console.log(`${Math.round((Date.now() - began) / 1000)} s, ${n + 1} words`);
  }
  await sleep(2000);
  const lost = sides.map((s) => n - s.words.filter((w, i) => w === i).length);
  console.log(`TALKED: ${n} words each way, ${lost.join(' and ')} lost or out of order; ${sides.map((s) => s.states).join(' and ')} states; ${Math.round(sides[0].link.rtt)} ms there and back; ${tries} sockets in all.`);
  const cut = sides.some((s) => s.over);
  for (const { link } of sides) link.close();
  if (cut) console.log('CUT SHORT: the link ended by itself.');
  return !cut && !lost.some(Boolean);
}

/** In each page: no straight link finds a way. */
const onlyRelay = () => {
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real { constructor() { super({ iceServers: [], iceTransportPolicy: 'relay' }); } };
};

async function played() {
  const { chromium } = await import('@playwright/test');
  const { softCard, takeSoftCard } = await import('../../tests/_support/softCard.js'), { noPicture } = await import('../../tests/_support/noPicture.js');
  const browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chromium', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } : softCard());
  const pages = {};
  try {
    let bytes = 0, places = 0; // what the two sent the relay, and how often the friend has told the host where they are
    const open = async (who) => {
      const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
      pages[who] = page;
      if (process.platform !== 'darwin') { await page.addInitScript(takeSoftCard); await page.addInitScript(noPicture); }
      await page.addInitScript(onlyRelay);
      page.on('console', (m) => { if (/coop/.test(m.text())) console.log(`[${who}] ${m.text().slice(0, 300)}`); });
      page.on('websocket', (ws) => { if (ws.url().includes('/api/relay')) ws.on('framesent', ({ payload }) => { bytes += payload.length; if (who === 'friend' && typeof payload !== 'string') places += 1; }); });
      return page;
    };
    const host = await open('host'), guest = await open('friend');
    const play = (page, ms) => page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().click({ timeout: ms });
    await host.goto(`${SITE}/`);
    await host.getByTestId('title-friends').click({ timeout: 60000 });
    await host.getByTestId('coop-open').click();
    const code = await host.getByTestId('coop-code').textContent({ timeout: 30000 });
    await host.getByTestId('coop-panel').getByRole('button', { name: 'Close', exact: true }).click();
    await play(host, 90000);
    await guest.goto(`${SITE}/?join=${code.trim()}`);
    await guest.getByTestId('join-knock').click({ timeout: 60000 });
    await host.getByTestId('coop-knock').waitFor({ timeout: 60000 });
    await host.locator('body').press('KeyO');
    await play(guest, 120000);
    // A friend says where they are from the moment they stand in the host's world, and not before.
    const looks = async () => { for (const [who, page] of Object.entries(pages)) console.log(`${Math.round((Date.now() - began) / 1000)} s [${who}] shows:`, (await page.locator('body').innerText().catch(String)).replace(/\s+/g, ' ').slice(0, 200)); };
    const began = Date.now();
    for (let i = 0; places < 20; i++) { if (i === 30) throw new Error('the friend never stood in the host\'s world'); await sleep(5000); if (i % 3 === 0) await looks(); }
    const landing = bytes;
    await sleep(30_000);
    await looks();
    if (process.env.COOP_SHOTS) for (const [who, page] of Object.entries(pages)) await page.screenshot({ path: `${process.env.COOP_SHOTS}-${who}.png` });
    if (!(bytes > landing)) throw new Error('nothing goes through the relay');
    console.log(`CARRIED: the two stand in one world. ${Math.round(landing / 1000)} KB to get in, then ${((bytes - landing) / 30_000).toFixed(1)} KB a second, both ways together.`);
  } catch (e) {
    for (const [who, page] of Object.entries(pages)) console.log(`[${who}] shows:`, (await page.locator('body').innerText({ timeout: 5000 }).catch(String)).replace(/\s+/g, ' ').slice(-400));
    throw e;
  } finally { await browser.close(); }
}

if (!await met()) process.exitCode = 1;
else if (process.argv.includes('--play')) await played();
