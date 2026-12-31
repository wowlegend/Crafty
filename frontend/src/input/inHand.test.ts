import { beforeEach, expect, it, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';

let t = 1000;
vi.mock('../game/clock.ts', async (real) => ({ ...await real<object>(), playNow: () => t }));
const { buildKeyDown, buildKeyUp, holdBlock, minHand } = await import('./inHand.ts');
const building = () => useGameStore.getState().building > 0;
const home = { x: 0, z: 0 };
beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); t += 1e6; });

it('twenty blocks go down with a look at the wall between them, and one in hand goes back once nothing more is built', () => {
  expect(building(), 'the spell has the hand first').toBe(false);
  useGameStore.getState().setSelectedBlock('stone');
  for (let n = 0; n < 20; n++) { t += 40_000; minHand({ x: n, z: 0 }, false); expect(building(), `block ${n + 1}`).toBe(true); holdBlock(); }
  t += 95_000; minHand({ x: 19, z: 0 }, false);
  expect(building()).toBe(false);
});

it('a fight takes it out of the hand in a few seconds, and one chosen in the fight goes down there', () => {
  holdBlock(); t += 20_000; minHand(home, true);
  expect(building()).toBe(false);
  useGameStore.getState().setSelectedBlock('stone'); t += 3000; minHand(home, true);
  expect(building()).toBe(true);
});

it('whoever has walked off is not building any more', () => {
  holdBlock(); minHand(home, false); minHand({ x: 20, z: 0 }, false);
  expect(building()).toBe(true);
  minHand({ x: 40, z: 0 }, false);
  expect(building()).toBe(false);
});

it('the shape picked on the Build page outlasts a fight, and is one block again once the building is over', () => {
  const shape = () => useGameStore.getState().buildingMode;
  useGameStore.getState().setBuildingMode('delete'); minHand(home, false);
  t += 20_000; minHand(home, true);
  expect([building(), shape()]).toEqual([false, 'delete']);
  minHand({ x: 40, z: 0 }, false);
  expect(shape()).toBe('single');
  useGameStore.getState().setBuildingMode('wall'); minHand(home, false);
  t += 95_000; minHand(home, false);
  expect(shape()).toBe('single');
});

it('C with a click, as a controller\'s two triggers send them, builds block after block however quickly, and leaves it in hand', () => {
  for (let n = 1; n <= 4; n++) { t += 400; buildKeyDown(); holdBlock(); t += 60; buildKeyUp(); expect(building(), `block ${n}`).toBe(true); }
});

it('a tap of C takes the block in hand and another puts it back; held through a click it stays', () => {
  buildKeyDown(); t += 100; buildKeyUp();
  expect(building()).toBe(true);
  buildKeyDown(); t += 900; buildKeyUp();
  expect(building()).toBe(true);
  buildKeyDown(); t += 100; buildKeyUp();
  expect(building()).toBe(false);
});
