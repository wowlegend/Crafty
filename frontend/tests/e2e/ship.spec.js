import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// The ship, played: from the dock aboard with the talk key, out to sea with W and a turn, the wheel let go, and ashore again
// the only way there is. It holds the join nothing else runs: the Player loop's body carried by her deck (Components.jsx),
// the wheel's keys kept from the walk, and her place kept in the save.
test.use({ e2eDprCap: 0.25 }); // it reads no pixel, and open water is a screen full of it
const ship = (page) => page.evaluate(() => {
  const door = window.__craftyTest.call('ship');
  if (!door) return null;
  const { x, y, z, yaw } = door.hull(), s = window.useGameStore.getState(), p = s.playerRigidBodyRef.current.translation();
  return { x, y, z, yaw, way: door.headway(), aboard: door.aboard(), steering: door.steering(), state: s.shipState, p: [p.x, p.y, p.z], saved: s.ship };
});

test('the ship: boarded from the dock, sailed out and turned, let go and left', async ({ page }) => {
  test.setTimeout(180000);
  await bootDev(page);
  await startPlayActive(page);
  await expect.poll(() => ship(page), { message: 'SETUP: the ship\'s chunk never came', timeout: 60000 }).not.toBeNull();
  const berth = await ship(page);
  // Beside her, as from the dock.
  await page.evaluate(({ x, z }) => window.useGameStore.getState().playerRigidBodyRef.current.setTranslation({ x: x - 3.6, y: 33, z }, true), berth);
  await expect.poll(async () => (await ship(page)).state, { timeout: 60000 }).not.toBeNull();
  await page.keyboard.press('KeyG');
  await expect.poll(async () => (await ship(page)).steering).toBe(true);

  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await ship(page)).way, { timeout: 40000 }).toBeGreaterThan(8);
  await page.keyboard.down('KeyA');
  await expect.poll(async () => (await ship(page)).yaw - berth.yaw, { timeout: 40000 }).toBeGreaterThan(0.3);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyW');
  const out = await ship(page);
  expect(Math.hypot(out.x - berth.x, out.z - berth.z), 'she never left her berth').toBeGreaterThan(12);
  // Whoever steers is at the wheel, however fast she goes: a few metres off her middle, on the quarterdeck.
  expect(Math.hypot(out.p[0] - out.x, out.p[2] - out.z)).toBeLessThan(8);

  await page.keyboard.press('KeyG');
  await expect.poll(async () => (await ship(page)).steering).toBe(false);
  await expect.poll(async () => Math.abs((await ship(page)).way), { timeout: 40000 }).toBeLessThan(out.way * 0.6);
  // Her place is kept every two seconds while she makes way: at ten metres a second a save lags twenty, and catches up as she slows.
  await expect.poll(async () => { const s = await ship(page); return Math.hypot(s.saved.x - s.x, s.saved.z - s.z); }, { message: 'where she lies is not what a save would keep', timeout: 40000 }).toBeLessThan(6);
  const lies = await ship(page);
  expect(lies.aboard).toBe(true);

  // Put over the side, the player is in the water and not dragged back.
  await page.evaluate(({ x, z }) => window.useGameStore.getState().playerRigidBodyRef.current.setTranslation({ x: x + 14, y: 29, z }, true), lies);
  await expect.poll(async () => (await ship(page)).aboard).toBe(false);
});
