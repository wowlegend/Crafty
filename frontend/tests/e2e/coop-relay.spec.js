import { test, expect, lendCard } from './_fixtures.js';
import { bootDev, startPlay } from './_boot.js';
import { DEFAULT_PROFILE, profileSeed, seedStorage } from '../../scripts/visual/_profile.mjs';

// TWO WHOSE NETWORKS LET NO STRAIGHT LINK THROUGH: every way of WebRTC's is shut in both browsers, and they play by the relay
// (api/_coop/relay.js). What they do once they are in is coop.spec.js's.
test.use({ e2eDprCap: 0.5, lean: 'blind' });

const shut = () => {
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real { constructor() { super({ iceServers: [], iceTransportPolicy: 'relay' }); } };
};
const enter = async (page) => { await startPlay(page); await page.evaluate(() => { window.useGameStore.getState().markGameStarted(); }); };
const friend = (page) => page.evaluate(() => window.__craftyTest.call('readFriends')[0] ?? null);

test('two who cannot link straight meet by the relay, let in once, and see each other walk', async ({ page: guest, browser }) => {
  test.setTimeout(300000);
  const context = await browser.newContext();
  const host = await context.newPage();
  await lendCard(host);
  await host.addInitScript(seedStorage, profileSeed(DEFAULT_PROFILE));
  await host.addInitScript(() => { window.__craftyE2eDprCap = 0.5; window.__e2eLean = 'blind'; });
  let bytes = 0;
  for (const [who, p] of [['host', host], ['guest', guest]]) {
    await p.addInitScript(shut);
    p.on('console', (m) => { if (/coop/.test(m.text())) console.log(`[${who}] ${m.text().slice(0, 400)}`); });
    p.on('websocket', (ws) => { if (ws.url().includes('/api/relay')) { ws.on('framesent', ({ payload }) => { bytes += payload.length; }); ws.on('close', () => console.log(`[${who}] a relay socket closed`)); } });
  }
  try {
    await bootDev(host);
    await host.getByTestId('title-friends').click();
    await host.getByTestId('coop-open').click();
    const code = await host.getByTestId('coop-code').textContent({ timeout: 20000 });
    await host.getByTestId('coop-panel').getByRole('button', { name: 'Close', exact: true }).click();
    await enter(host);

    await guest.goto(`/?join=${code}`);
    await guest.getByTestId('join-knock').click();
    await expect(host.getByTestId('coop-knock')).toBeVisible({ timeout: 40000 });
    await host.keyboard.press('KeyO');
    await guest.waitForFunction(() => !!window.__craftyTest?.ready?.(), null, { timeout: 120000 });
    await enter(guest);
    await expect.poll(async () => (await friend(host))?.seen, { timeout: 60000 }).toBe(true);
    await expect.poll(async () => (await friend(guest))?.seen, { timeout: 30000 }).toBe(true);
    await expect(host.getByTestId('coop-knock'), 'the host is asked once').toBeHidden();

    const landing = bytes, began = Date.now();
    const at = await guest.evaluate(() => { const b = window.useGameStore.getState().playerRigidBodyRef.current, t = b.translation(); b.setTranslation({ x: t.x + 3, y: t.y + 0.5, z: t.z }, true); return { x: t.x + 3, z: t.z }; });
    await expect.poll(async () => { const f = await friend(host); return Math.hypot(f.x - at.x, f.z - at.z); }, { timeout: 20000 }).toBeLessThan(1);
    await guest.waitForTimeout(10000);
    console.log(`[coop] by the relay: ${Math.round(landing / 1000)} KB to get in, then ${((bytes - landing) / (Date.now() - began)).toFixed(1)} KB a second, both ways together`);
    expect(landing).toBeGreaterThan(0);
  } catch (e) {
    for (const [who, p] of [['host', host], ['guest', guest]]) console.log(`[${who}]`, await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(-400)).catch(String));
    throw e;
  } finally { await context.close(); }
});
