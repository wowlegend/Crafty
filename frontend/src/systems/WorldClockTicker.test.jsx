// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { WorldClockTicker } = await import('./WorldClockTicker.tsx');
const { isWorldFrozenNow, playNow, worldNow } = await import('../game/worldClock.ts');
const { useGameStore } = await import('../store/useGameStore');
const { setFriends } = await import('../net/players.ts');
const { setActive } = await import('../input/inputState');

let now, root, seen;
beforeEach(async () => {
  now = 50000; seen = 'visible';
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen);
  useGameStore.setState({ gameStarted: true, isAlive: true });
  setActive(true); // a phone has no lock to lose: nothing takes the input away from a page that is left
  root = await mountR3F(<WorldClockTicker />);
});
afterEach(async () => { await root.unmount(); setFriends([]); setActive(false); useGameStore.setState({ gameStarted: false }); vi.restoreAllMocks(); });

const frames = async (n) => { for (let i = 0; i < n; i++) { now += 16; await root.step(1, 0.016); } };
const show = (v) => { seen = v; document.dispatchEvent(new Event('visibilitychange')); };
/** What the two clocks went while the player answered a message for a minute. */
async function minuteAway() {
  await frames(5);
  const from = [worldNow(), playNow()];
  now += 10;
  show('hidden');
  now += 60000;
  show('visible');
  await frames(1);
  return [worldNow() - from[0], playNow() - from[1]];
}

it('alone, a player who leaves the page comes back to the moment they left', async () => {
  for (const went of await minuteAway()) expect(went).toBeLessThan(100);
  expect(isWorldFrozenNow()).toBe(false);
  show('hidden');
  expect(isWorldFrozenNow(), 'and nothing that runs on a timer goes on without them').toBe(true);
});

it('a world with friends in it goes on without them', async () => {
  setFriends([{ id: 1, self: false, x: 0, y: 0, z: 0, alive: true }]);
  for (const went of await minuteAway()) expect(went).toBeGreaterThan(60000);
});

it('on an iPad that two apps share, the world waits while they type in the other one, and goes on at a touch', async () => {
  vi.stubGlobal('navigator', Object.create(navigator, { maxTouchPoints: { value: 5 } }));
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  await frames(5);
  window.dispatchEvent(new Event('blur'));
  expect(isWorldFrozenNow(), 'the focus went to a box of the page itself').toBe(false);
  focus.mockReturnValue(false);
  const from = worldNow();
  window.dispatchEvent(new Event('blur'));
  expect(isWorldFrozenNow()).toBe(true);
  await frames(100);
  expect(worldNow() - from).toBeLessThan(50);
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(isWorldFrozenNow()).toBe(false);
  await frames(100);
  expect(worldNow() - from).toBeGreaterThan(1500);
  vi.unstubAllGlobals();
});
