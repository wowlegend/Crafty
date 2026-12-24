import { test, expect } from './_fixtures.js';

// THE GAME MOVES TO AN ADDRESS OF ITS OWN (src/game/newHome.ts) and takes what a browser kept at the old one along. Both addresses are
// real here, with a storage each, and this build answers at both.
test.use({ lean: 'blind' });

const OLD = 'https://crafty-game.vercel.app', HOME = 'https://crafty.neondrop.gg';
const world = (id, level, at, blocks = 0) => ({ id, name: id, created_at: at, saved_at: at, is_owner: true, landKept: { from: 1 }, progression: { level, totalXP: level * 100, coins: 5 }, world_data: { blocks: Array.from({ length: blocks }, (_, i) => [`${i % 97}_${40 + (i % 31)}_${i % 89}`, 3]) } });

test('worlds kept at the old address are there at the new one, and stay where they were', async ({ page, context, baseURL }) => {
  test.setTimeout(180000);
  let open = false;
  await context.route((url) => [OLD, HOME].includes(url.origin), async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/home.json') { await route.fulfill({ json: { open }, headers: { 'access-control-allow-origin': '*' } }); return; }
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) });
  });
  const kept = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^crafty_world_save|^crafty_settings$|^crafty\.hero$/.test(k)).map(([k, v]) => [k, JSON.parse(k === 'crafty.hero' ? JSON.stringify(v) : v)])));
  const title = () => page.waitForFunction(() => window.useGameStore?.getState().atTitle && document.querySelector('[data-testid="title-screen"]'), null, { timeout: 60000 });

  const worlds = [world('local_2', 9, '2026-12-23T10:00:00.000Z', 20000), world('local_1', 3, '2026-06-02T10:00:00.000Z')];
  await page.goto(`${OLD}/face-16.png`);
  await page.evaluate((all) => {
    localStorage.setItem('crafty_world_saves', JSON.stringify(all.map(({ id, name, created_at, saved_at, is_owner }) => ({ id, name, created_at, saved_at, is_owner }))));
    for (const w of all) localStorage.setItem(`crafty_world_save_${w.id}`, JSON.stringify(w));
    localStorage.setItem('crafty.hero', 'spellblade'); localStorage.setItem('crafty_onboarded', '1');
  }, worlds);

  await page.goto(`${OLD}/`);
  await title();
  expect(new URL(page.url()).origin, 'not before it is open').toBe(OLD);

  open = true;
  await page.goto(`${OLD}/`).catch(() => {}); // on its way elsewhere before it has loaded
  await page.waitForURL(`${HOME}/`, { timeout: 60000 });
  await title();
  await expect(page.getByTestId('title-notice')).toBeVisible();
  await expect(page.getByTestId('title-continue')).toBeVisible();
  const there = await kept();
  for (const w of worlds) expect(there[`crafty_world_save_${w.id}`]).toEqual(w);
  expect(there['crafty.hero']).toBe('spellblade');

  await page.goto(`${OLD}/?stay`);
  await title();
  const here = await kept();
  for (const w of worlds) expect(here[`crafty_world_save_${w.id}`]).toEqual(w);
});
