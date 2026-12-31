import { test, expect, equip } from './_fixtures.js';
import { bootDev, startPlay } from './_boot.js';
import { DEFAULT_PROFILE, profileSeed, seedStorage } from '../../scripts/visual/_profile.mjs';

// A FRIEND WHO COMES BACK (net/session.ts backToDoor): their own line drops for half a minute, and then they open the invite in a second tab. Two
// browsers that share no storage, and a real link between them.
test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, e2eDprCap: 0.5, lean: 'blind' });

const store = (page, fn) => page.evaluate(`(${fn})(window.useGameStore)`);
const friends = (page) => page.evaluate(() => window.__craftyTest.call('readFriends'));
const enter = async (page) => { await startPlay(page); await store(page, (s) => { s.getState().markGameStarted(); }); };
const isIn = async (guest, host) => {
  await guest.waitForFunction(() => !!window.__craftyTest?.ready?.(), null, { timeout: 90000 });
  await expect.poll(async () => (await friends(host)).filter((f) => f.seen).length, { timeout: 60000 }).toBe(1);
  await expect.poll(async () => (await friends(guest))[0]?.seen, { timeout: 30000 }).toBe(true);
};

test('a friend whose line drops, or who opens the invite twice, is in the world once and stays there', async ({ page: guest, browser }) => {
  test.setTimeout(600000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false }), host = await context.newPage();
  await equip(host);
  await host.addInitScript(seedStorage, profileSeed(DEFAULT_PROFILE));
  await host.addInitScript(() => { window.__craftyE2eDprCap = 0.5; window.__e2eLean = 'blind'; });
  // The browser's switch for "no internet" leaves a WebRTC link up, so its connections are kept at hand here to be cut.
  await guest.addInitScript(() => {
    const made = window.__links = [], Own = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Own { constructor(...a) { super(...a); made.push(this); } };
  });
  for (const [who, p] of [['host', host], ['friend', guest]]) p.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) console.log(`[${who}] ${m.text().slice(0, 300)}`); });
  let loads = 0;
  guest.on('load', () => { loads += 1; });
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
    await guest.waitForFunction(() => !!window.__craftyTest?.ready?.(), null, { timeout: 60000 });
    await enter(guest);
    await isIn(guest, host);
    await guest.waitForTimeout(11_000); // a line that breaks sooner is not gone after

    // The line drops. The page stays and says so, and with the line back they are in again: nobody pressed anything, on either side.
    const before = loads;
    await guest.context().setOffline(true);
    await guest.evaluate(() => { for (const pc of window.__links) pc.close(); });
    await expect(guest.getByTestId('coop-ended')).toContainText('Your internet dropped', { timeout: 40000 });
    await guest.waitForTimeout(5000);
    expect(loads, 'the page loaded again with no internet').toBe(before);
    await guest.context().setOffline(false);
    await isIn(guest, host);
    expect(loads).toBe(before + 1);
    await guest.waitForTimeout(11_000);

    // The invite again, in a second tab: they are let in there unasked, and the first tab says where they are and stays as it is.
    const tab = await guest.context().newPage();
    await equip(tab);
    await tab.goto(`/?join=${code}`);
    await tab.getByTestId('join-knock').click();
    await tab.waitForFunction(() => !!window.__craftyTest?.ready?.(), null, { timeout: 90000 });
    await enter(tab);
    await isIn(tab, host);
    await expect(guest.getByTestId('coop-ended')).toContainText('another tab', { timeout: 10000 });
    await tab.waitForTimeout(30_000);
    expect(loads, 'the first tab came back and put the second one out').toBe(before + 1);
    expect((await friends(host)).length).toBe(1);
    await expect(tab.getByTestId('coop-ended')).toHaveCount(0);
    expect(await store(tab, (st) => st.getState().slotConflict ?? null), 'a late save of the first tab stopped this one').toBe(null);
  } catch (e) {
    // The pages' own words on it: a run far away leaves nothing else to go by.
    for (const p of [host, ...guest.context().pages()]) console.log(p === host ? '[host]' : '[friend]', p.url(), JSON.stringify(await friends(p).catch(String)), await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 500)).catch(String));
    throw e;
  } finally { await context.close().catch(() => {}); }
});
