import { beforeEach, expect, it } from 'vitest';
import { beastAct } from '../game/beastAct.ts';
import { advance } from '../game/clock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { aloft, soar } from './soar.ts';
import { flies } from './titan.ts';

let high = 0, wall = 5000, beats = 0;
const fly = (s: number, up: boolean, { element = 'lightning', pitch = 0, ahead = 1, first = false }: { element?: 'fire' | 'lightning' | 'ice'; pitch?: number; ahead?: number; first?: boolean } = {}) => {
  let far = 0;
  for (let t = 0; t < s; t += 1 / 60) { wall += 1000 / 60; advance(wall, wall, false, 1); const v = soar({ ahead, side: 0, up }, 0, pitch, { element, under: high, first, beats: () => { beats++; } }, 1 / 60); if (v) { high = Math.max(0, high + v.y / 60); far += -v.z / 60; } }
  return far;
};
beforeEach(() => { high = 2; beats = 0; beastAct.from = -1e9; soar({ ahead: 0, side: 0, up: false }, 0, 0, { element: 'ice', under: 0, first: false, beats() {} }, 0.1); });

it('the hawk climbs while the key is held, beating its wings, and sails far when it is let go', () => {
  fly(4, true);
  expect(high).toBeGreaterThan(25);
  expect(beats).toBeGreaterThan(5);
  const from = high, far = fly(5, false);
  expect(far).toBeGreaterThan(70);
  expect(from - high).toBeLessThan(10);
  fly(5, false, { pitch: -0.9 });
  expect(aloft(), 'a dive, and down again').toBe(false);
});
it('no higher than it may, and in a first fight lower still', () => {
  fly(30, true);
  expect(high).toBeLessThan(52);
  high = 2; fly(8, true, { first: true });
  expect(high).toBeLessThan(14);
});
it('nothing with horns flies, nor one who stands, nor one whose power has its body', () => {
  fly(1, true, { element: 'ice' }); expect(aloft()).toBe(false);
  high = 0; fly(1, true); expect(aloft()).toBe(false);
  high = 5; fly(1, true); expect(aloft()).toBe(true);
  beastAct.from = wall; fly(0.1, true); expect(aloft()).toBe(false);
});
it('a form that runs out in the air, or dives into the sea, leaves nothing of its flight to the next', () => {
  const flown = () => { high = 20; fly(1, true); return aloft(); }, frame = (wet: boolean) => flies(0, 0, true, wet, 1 / 60);
  useGameStore.setState({ beastFormActive: true, activeBeastForm: 'lightning' });
  expect(flown()).toBe(true);
  expect([frame(true), aloft()]).toEqual([null, false]);
  expect(flown()).toBe(true);
  useGameStore.setState({ beastFormActive: false, activeBeastForm: null });
  expect([frame(false), aloft()]).toEqual([null, false]);
});
