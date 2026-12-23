#!/usr/bin/env node
/**
 * Whether the relay for friends whose networks will not link works on the live site. It never sees or shows the keys.
 *
 *   node scripts/dev/coop-relay.mjs          asks the live service for a loan the way the game does, and says what came of
 *                                            it: exit 0 lent, 1 not. Needs no browser. Takes one of the day's loans.
 *   node scripts/dev/coop-relay.mjs --play   then lets two browsers meet with every straight way shut, so that only the
 *                                            relay can carry them (.github/workflows/coop.yml, label `relay`).
 *
 * COOP_SITE names another site.
 */
const SITE = process.env.COOP_SITE || 'https://crafty-game.vercel.app';
const SAYS = {
  none: 'NOT SET UP: this deployment has no relay keys. Keys saved in Vercel count from the next deployment.',
  down: 'REFUSED: the keys are there, and Cloudflare would not lend with them. One of the two is wrong, or was deleted.',
  spent: 'SPENT: today\'s loans are used up (LOANS_A_DAY in api/_coop/rooms.js), or the count could not be kept.',
};

async function ask(op, args) {
  const res = await fetch(`${SITE}/api/coop`, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE }, body: JSON.stringify({ op, ...args }) });
  const body = await res.json();
  if (!res.ok) throw new Error(`${op}: ${res.status} ${body.error}`);
  return body;
}

async function lent() {
  const sdp = 'v=0\r\ns=relay check\r\n';
  const { code, secret } = await ask('open');
  try {
    const { ticket } = await ask('knock', { code, name: { first: 0, second: 0, colour: 0 }, offer: sdp });
    await ask('answer', { code, secret, slot: ticket.slot, id: ticket.id, sdp });
    const { relay, iceServers } = await ask('ice', { code, id: ticket.id });
    if (relay !== 'lent') { console.log(SAYS[relay] ?? `not lent: ${relay}`); return false; }
    console.log('LENT: Cloudflare gave a loan with the saved keys, at', new Set(iceServers.filter((s) => s.username).flatMap((s) => s.urls).map((u) => u.split('?')[0])).size, 'addresses');
    return true;
  } finally { await ask('close', { code, secret }).catch(() => {}); }
}

/** In each page: a link without a relay finds no way at all, and one with a relay may use nothing else. */
const onlyRelay = () => {
  const Real = window.RTCPeerConnection;
  window.__links = [];
  window.RTCPeerConnection = class extends Real {
    constructor({ iceServers }) {
      const relays = iceServers.filter((s) => s.username);
      super({ iceServers: relays, iceTransportPolicy: 'relay' });
      window.__links.push(this);
    }
  };
};
const carried = (page) => page.evaluate(async () => {
  for (const pc of window.__links) {
    if (pc.connectionState !== 'connected') continue;
    const all = [...(await pc.getStats()).values()];
    const pair = all.find((r) => r.type === 'candidate-pair' && r.nominated);
    return ['local', 'remote'].map((s) => all.find((r) => r.id === pair?.[`${s}CandidateId`])?.candidateType).join(' to ');
  }
  return null;
});

async function played() {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const open = async () => { const page = await (await browser.newContext()).newPage(); await page.addInitScript(onlyRelay); return page; };
    const host = await open(), guest = await open();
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
    await host.keyboard.press('KeyO');
    try { await play(guest, 120000); } catch { throw new Error(`the friend never got in: ${await guest.getByTestId('join-problem').textContent({ timeout: 1000 }).catch(() => 'still trying')}`); }
    await host.waitForFunction(() => /\w/.test(document.querySelector('[data-testid="coop-party"]')?.innerText ?? ''), null, { timeout: 150000 });
    console.log('CARRIED: the two stand in one world, linked', await carried(guest));
  } finally { await browser.close(); }
}

if (!await lent()) process.exitCode = 1;
else if (process.argv.includes('--play')) await played();
