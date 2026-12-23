import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// The ship, played: from the dock aboard with the talk key, out to sea with W and a turn, the wheel let go, and ashore again
// the only way there is. It holds the join nothing else runs: the Player loop's body carried by her deck (player/stride.ts),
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
  // She still runs on: the store's own record is up to two seconds behind her, and a save brings it up to her.
  const lies = await page.evaluate(() => {
    const st = window.useGameStore.getState(), p = st.playerRigidBodyRef.current.translation();
    st.saveActiveWorld({ x: p.x, y: p.y, z: p.z });
    const door = window.__craftyTest.call('ship'), { x, z } = door.hull();
    return { x, z, aboard: door.aboard(), saved: window.useGameStore.getState().ship };
  });
  expect(lies.aboard).toBe(true);
  expect(Math.hypot(lies.saved.x - lies.x, lies.saved.z - lies.z), 'where she lies is not what a save keeps').toBeLessThan(0.1);

  // Put over the side, the player is in the water and not dragged back.
  await page.evaluate(({ x, z }) => window.useGameStore.getState().playerRigidBodyRef.current.setTranslation({ x: x + 14, y: 29, z }, true), lies);
  await expect.poll(async () => (await ship(page)).aboard).toBe(false);
});
