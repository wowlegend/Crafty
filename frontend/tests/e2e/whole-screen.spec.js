import { test, expect, lendCard } from './_fixtures.js';
import { bootDev } from './_boot.js';
import { readFileSync } from 'node:fs';
// Reads the page and its storage, never a pixel (_fixtures.js lean).
test.use({ lean: 'blind', profile: 'fresh', isMobile: true, hasTouch: true, viewport: { width: 956, height: 440 }, deviceScaleFactor: 1 });

// THE WHOLE SCREEN ON A PHONE OR A TABLET (input/fullScreen.ts), and the player's worlds going along to where it is had.
//   where the browser gives it: a finger on Start takes it; leaving is a no that play remembers; the button is a yes again.
//   where it does not, an iPhone's: a player who comes back is told once of the home screen icon, and while the steps are open
//   the page's own address carries the worlds. Opened in a storage of its own, as iOS gives an icon, that address has them.
// What Safari's own Add to Home Screen does with that address is asked of Safari: scripts/visual/home-screen.mjs.
const full = (page) => page.evaluate(() => !!document.fullscreenElement);
const seen = (page, id) => page.getByTestId(id).waitFor({ timeout: 30000 });

test('a finger on Start takes the whole screen, leaving it is remembered, and its button brings it back', async ({ page }) => {
  test.setTimeout(180000);
  await bootDev(page);
  expect(await page.evaluate(() => document.fullscreenEnabled), 'SETUP: this browser gives no page the whole screen').toBe(true);
  await page.getByTestId('title-start').tap();
  await expect.poll(() => full(page), { message: 'play did not take the screen' }).toBe(true);
  await seen(page, 'touch-action');
  // The player swipes it away: the page is told afterwards, as it is here.
  await page.evaluate(() => document.exitFullscreen());
  await page.touchscreen.tap(700, 200); // the other thumb, still at play
  await expect.poll(() => page.evaluate(() => localStorage.getItem('crafty_full_screen'))).toBe('0');
  await page.touchscreen.tap(700, 200);
  await page.waitForTimeout(800);
  expect(await full(page), 'a touch in play took back a screen the player had left').toBe(false);
  // Paused, the button stands beside the way out, and is a yes that lasts.
  await page.getByTestId('touch-pause').tap();
  await page.getByTestId('full-screen').tap();
  await expect.poll(() => full(page)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('crafty_full_screen'))).toBe('1');
});

test('where a browser gives none, a player who comes back is shown the icon once, and it opens with their worlds', async ({ page, browser, baseURL }) => {
  test.setTimeout(240000);
  // An old world, dug and built in for weeks: as much again as most ever hold.
  const save = JSON.parse(readFileSync(new URL('../saves/2026-12-23-pup-and-glider.json', import.meta.url), 'utf8'));
  save.name = 'Greenhollow';
  let h = 7;
  const roll = (n) => { h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0; return h % n; };
  for (let i = 0; i < 20000; i++) save.world_data.blocks.push([`${roll(300) - 150}_${40 + roll(30)}_${roll(300) - 150}`, roll(12)]);
  await page.addInitScript((s) => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => false }); // as an iPhone's Safari has it
    if (localStorage.getItem('crafty_world_saves')) return;
    localStorage.setItem(`crafty_world_save_${s.id}`, JSON.stringify(s));
    localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: s.id, name: s.name, created_at: s.created_at, saved_at: s.saved_at, is_owner: true }]));
  }, save);
  await bootDev(page);
  const kept = () => page.evaluate((id) => localStorage.getItem(`crafty_world_save_${id}`), save.id);
  const was = await kept(), home = page.url();
  await expect(page.getByTestId('full-screen'), 'a button for what this browser cannot do').toHaveCount(0);
  await page.getByTestId('home-offer-how').tap();
  await seen(page, 'home-screen-panel');
  await expect.poll(() => page.url().includes('#CRAFTY1.'), { message: 'the address never took the worlds up' }).toBe(true);
  const link = page.url();
  console.log(`[whole-screen] a save of ${Math.round(was.length / 1024)} KB is an address of ${Math.round(link.length / 1024)} KB`);
  expect(await page.evaluate(() => !!document.querySelector('link[rel=manifest]')), 'an icon would open the address in the manifest, with no worlds').toBe(false);

  const icon = await browser.newContext({ baseURL, viewport: { width: 956, height: 440 }, isMobile: true, hasTouch: true });
  try {
    const there = await icon.newPage();
    await lendCard(there);
    await there.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }); });
    const worlds = () => there.evaluate(() => ({ ids: JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]').map((w) => w.id), hash: location.hash.length }));
    for (const time of ['first time', 'second time', 'time it is pasted over the open game']) {
      if (time === 'second time') await there.goto('about:blank');
      await bootDev(there, { path: link });
      await expect.poll(() => worlds().catch(() => null), { message: `the ${time}`, timeout: 30000 }).toEqual({ ids: [save.id], hash: 0 });
      await seen(there, 'title-continue');
      await expect(there.getByTestId('home-offer'), 'from the icon there is nothing to offer').toHaveCount(0);
    }
    expect(await there.evaluate((id) => JSON.parse(localStorage.getItem(`crafty_world_save_${id}`)).world_data.blocks.length, save.id)).toBe(save.world_data.blocks.length);
  } finally { await icon.close(); }

  // Closed, the address is the game's again; the world is untouched; and the title has said its word.
  await page.locator('.menu-close').tap();
  await seen(page, 'title-continue');
  expect(page.url()).toBe(home);
  expect(await kept()).toBe(was);
  await page.reload();
  await seen(page, 'title-continue');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('home-offer')).toHaveCount(0);
});
