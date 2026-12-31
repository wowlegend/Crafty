import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE GAME IS WON, AND THE PLAYER GOES ON: the three ways out of the ending, each in the running game through its own page
// loads. A finished world is played, the treasure is taken (ui/ending/ending.ts showEnding, what the giant's mission calls),
// and the choice is pressed as a player presses it. Its rules, words and guards are ui/ending/*.test.*; only the browser can
// say that the page that comes back really stands in the land it should, and that the won world is still there to open.
test.use({ lean: 'blind' });

const world = (page) => page.evaluate(() => {
  const s = window.useGameStore.getState();
  return { seed: s.worldSeed, level: s.level, coins: s.coins, won: s.gameWon, ending: s.endingPending, slot: s._sessionWorldId, mark: s.worldBlocks.get('3_90_3') ?? null };
});
const listed = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('crafty_world_saves') || '[]').map((w) => ({ id: w.id, name: w.name })));

/** In the page: end the story as the giant's mission does. */
const win = (page) => page.evaluate(() => {
  const s = window.useGameStore.getState();
  window.useGameStore.setState({ missions: { ...s.missions, giant: { done: true } } });
  window.__craftyTest.call('showEnding');
});
const awake = (page) => page.locator('[data-testid="ending-choices"][data-awake]').waitFor({ timeout: 60000 });

/** Press `id`, which reloads the page, and wait for the game that comes back. */
async function leaveBy(page, id) {
  await page.evaluate(() => { window.__before = true; });
  await page.waitForTimeout(600); // the second press of a double one answers nothing (src/input/ownPress.ts)
  await page.getByTestId(id).click();
  await page.waitForFunction(() => !window.__before && typeof window.useGameStore === 'function' && window.__craftyTest?.ready?.(), null, { timeout: 90000 });
}

test('keep exploring, play again and a new world', async ({ page }) => {
  test.setTimeout(420000);
  await bootDev(page);
  await startPlayActive(page);
  await page.evaluate(() => {
    const s = window.useGameStore.getState();
    s.markGameStarted();
    s.addCoins(777 - s.coins);
    window.useGameStore.setState({ level: 12, worldBlocks: new Map(s.worldBlocks).set('3_90_3', 1) });
    s.saveActiveWorld({ x: 0, y: 40, z: 0 });
  });
  const mine = await world(page);
  expect(mine.slot, 'SETUP: the world in play owns no slot').toBeTruthy();

  // Keep exploring, by Esc (a click on it is input-live.spec.js): the screen goes, and the world is the one it covered.
  await win(page);
  await awake(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('ending-screen')).toHaveCount(0, { timeout: 30000 });
  expect(await world(page)).toEqual({ ...mine, won: true, ending: false });

  // Play again: asked, unasked, asked again, and then the same land on its first day.
  await win(page);
  await awake(page);
  await page.getByTestId('ending-again').click();
  await page.getByTestId('ending-no').click();
  await page.getByTestId('ending-again').click();
  await leaveBy(page, 'ending-yes');
  const again = await world(page);
  expect(again).toMatchObject({ seed: mine.seed, level: 1, coins: 0, won: false, ending: false, mark: null });
  expect(again.slot).not.toBe(mine.slot);
  expect((await listed(page)).map((w) => w.id), 'the won world left the list').toEqual(expect.arrayContaining([mine.slot, again.slot]));

  // It is a world like any other: it builds, it is played, it is won, and a new one follows it on another seed.
  await startPlayActive(page);
  await win(page);
  await awake(page);
  await page.getByTestId('ending-new').click();
  await leaveBy(page, 'ending-yes');
  const fresh = await world(page);
  expect(fresh).toMatchObject({ level: 1, coins: 0, won: false, mark: null });
  expect(fresh.seed).not.toBe(mine.seed);
  await startPlayActive(page); // a land nobody chose still has ground to stand on
  const worlds = await listed(page);
  expect(worlds.map((w) => w.id)).toEqual(expect.arrayContaining([mine.slot, again.slot, fresh.slot]));
  console.log(`[ending] ${JSON.stringify({ worlds, seeds: [mine.seed, again.seed, fresh.seed] })}`);

  // And the first is still there to open, won and whole.
  await page.evaluate((id) => sessionStorage.setItem('crafty.boot', JSON.stringify({ world: id })), mine.slot);
  await page.evaluate(() => { window.__before = true; location.reload(); });
  await page.waitForFunction(() => !window.__before && window.__craftyTest?.ready?.(), null, { timeout: 90000 });
  expect(await world(page)).toEqual({ ...mine, won: true, ending: false });
});
