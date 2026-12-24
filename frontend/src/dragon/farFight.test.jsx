// @vitest-environment jsdom
// The dragon wakes for one friend, and another is a kilometre off: whose sky, music and screen have the fight on them.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { musicScene } from '../audio/musicScene.ts';
import { mayDuel } from '../net/duelRun.ts';
import { setFriends } from '../net/players.ts';
import { setNetRole } from '../net/role.ts';
import { canStartHold } from '../night/shrineHold.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { blightHeartSite } from '../world/blightHeart.ts';
import { useBossSystem } from './encounter.ts';

vi.mock('./loader.ts', () => ({ preloadDragon() {}, loadDragon() {} }));

const S = () => useGameStore.getState(), lair = blightHeartSite(), HOME = { x: 0, y: 20, z: 0 };
let felt;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  felt = [];
  useGameStore.setState({ ...useGameStore.getInitialState(), playerPosition: HOME, isAlive: true, getMobGroundLevel: () => 20,
    triggerHitstop: () => felt.push('freeze'), triggerCameraShake: () => felt.push('shake'), triggerBloomSpike: () => felt.push('flare'), addNotification: (key) => felt.push(key) }, true);
});
afterEach(() => { cleanup(); setNetRole('solo'); setFriends([]); vi.useRealTimers(); });
const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const go = (at) => { useGameStore.setState({ playerPosition: at }); wait(600); };
const shows = () => ({ sky: S().dangerLevel, music: musicScene(S()).track === 'boss', duel: mayDuel(S(), S().playerPosition), hold: canStartHold(S(), { key: '9_9', ...S().playerPosition }, S().playerPosition.x, S().playerPosition.z).ok });
const PEACE = { sky: 0, music: false, duel: true, hold: true }, WAR = { sky: 2, music: true, duel: false, hold: false };

it('is only told of it at home, and has it all once they come to the lair, until they have left', () => {
  setNetRole('guest', () => true);
  renderHook(() => useBossSystem(9));
  act(() => { useGameStore.setState({ bossActive: true }); });
  wait(600);
  expect([felt, shows()]).toEqual([['notice.bossAwakens'], PEACE]);
  act(() => { useGameStore.setState({ bossHealth: S().bossHealth * 0.4 }); });
  expect(felt, 'its phases are not news').toEqual(['notice.bossAwakens']);
  const off = (m) => ({ x: lair.x + m, y: 20, z: lair.z });
  for (const [m, has] of [[125, PEACE], [90, WAR], [110, WAR], [125, PEACE]]) { go(off(m)); expect([m, shows()]).toEqual([m, has]); }
});

it('and so is a host at home whose friend wakes it', () => {
  setNetRole('host', () => true);
  setFriends([{ id: 1, self: false, alive: true, level: 9, x: lair.x, y: 21, z: lair.z }]);
  renderHook(() => useBossSystem(9));
  wait(2200);
  expect(S().bossActive, 'SETUP: it never woke').toBe(true);
  expect([felt, shows()]).toEqual([['notice.bossAwakens'], PEACE]);
});
