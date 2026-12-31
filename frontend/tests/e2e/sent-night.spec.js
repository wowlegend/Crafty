import { test, expect } from './_fixtures.js';
import { bootDev, holdOffMonsters, startPlayActive } from './_boot.js';

// A NIGHT THAT A FRIEND SENT IS PLAYED, AND SENT BACK (src/night/openNight.ts): a page opened by the link stands in that land just before that dusk, with that lord
// coming; and once it is over, the paused game has the button that copies the next link. Each half is tested without a page; this is the way through both.
test.use({ lean: 'blind', permissions: ['clipboard-read', 'clipboard-write'] });

// An old land that was never carved says so (world/worldMint.ts savedSeed), as every page's own link does.
const NIGHT = '1.39u.1.7.3.14.4.19.0.1.9.2.Iron_Sword.VEkqAgY';

test('a link opens the very night, and its dawn can be sent on', async ({ page }) => {
  test.setTimeout(240000);
  await holdOffMonsters(page);
  await bootDev(page, { path: `/?night=${NIGHT}` });
  await expect(page.getByText('A friend sent you this night.')).toBeVisible({ timeout: 60000 });
  expect(new URL(page.url()).search).toBe('');
  await startPlayActive(page);
  const now = () => page.evaluate(() => { const s = window.useGameStore.getState(); return { seed: s.worldSeed, day: s.isDay, nights: s.nightCount, level: s.level, natures: s.lords?.coming?.natures?.length }; });
  expect(await now()).toEqual({ seed: 4242, day: true, nights: 6, level: 9, natures: 2 });
  await page.waitForFunction(() => window.useGameStore.getState().lordViews, null, { timeout: 60000 });
  // The clock, taken over the dusk and over the dawn.
  await page.evaluate(() => { const s = window.useGameStore.getState(); s.setGameTime(13 * 600 + 1); });
  expect((await now()).nights).toBe(7);
  await page.evaluate(() => { window.useGameStore.setState({ hearthFlame: 0.5 }); });
  await page.evaluate(() => { window.useGameStore.getState().setGameTime(14 * 600 + 1); });
  await page.evaluate(() => { window.useGameStore.getState().setShowFriends(true); });
  await page.getByTestId('send-night').click();
  await expect(page.getByTestId('send-night')).toContainText('Copied');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/Night 7 · \w+ the [^·]* · two flames left of four\n.*\/\?night=1\.39u\.1\.7\./);
});
