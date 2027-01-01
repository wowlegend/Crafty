// @vitest-environment jsdom
import { afterAll, expect, it, vi } from 'vitest';
import { installMissions } from '../../src/missions/missions.ts';
import { story } from '../../src/game/road.ts';
import { isWorldFrozenNow } from '../../src/game/worldClock.ts';
import { toWorld } from '../../src/missions/sites.ts';
import type { BuiltSite } from '../../src/missions/types.ts';
import { sitesHere } from '../../src/missions/ward.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { stepWanderer, wanderer } from '../../src/world/wandererHere.ts';

vi.useFakeTimers();
installMissions();
afterAll(() => { vi.useRealTimers(); });

it('a load in the tower has its scene though Start was pressed before the world was there: the game waits for the load, and the load for the scene', () => {
  const { x, y, z } = sitesHere().tower!, at = { x, y: y + 2, z }, here = () => useGameStore.getState().missionHere;
  useGameStore.setState({ gameStarted: true, isAlive: true, isSpawnChunkLoaded: true, worldDrawn: false, playerPosition: at });
  expect(isWorldFrozenNow()).toBe(true);
  vi.advanceTimersByTime(600);
  expect(here(), 'in a pause the missions stand still').toBe(null);
  useGameStore.setState({ resumeSpawn: at });
  vi.advanceTimersByTime(600);
  expect(here()).toBe('tower');
});

it('the giant walks on past a mission for whoever is near it, and stays out of its rooms and its sky', () => {
  const { tower, mirror, bell, rift } = sitesHere() as Record<string, BuiltSite>;
  let frame = 0;
  const seen = (s: BuiltSite, x: number, h: number, z: number) => {
    const at = { ...toWorld(s, x, z), y: s.floor + h };
    useGameStore.setState({ playerPosition: at, resumeSpawn: at });
    vi.advanceTimersByTime(600); stepWanderer(frame++, 0.03);
    return [useGameStore.getState().missionHere, !wanderer.out];
  };
  // On its back as it goes by the temple, and on foot beside each.
  expect([seen(mirror, 20, 60, -10), seen(mirror, 50, 12, -10), seen(bell, 40, 30, 0), seen(tower, 50, 3, 0), seen(rift, 30, -30, 10)])
    .toEqual([['mirror', true], ['mirror', true], ['bell', true], ['tower', true], ['rift', true]]);
  expect([seen(mirror, 3, 1.6, -10), seen(tower, 0, 3, 0), seen(tower, 0, -10, 0), seen(rift, 0, 1.6, 0)])
    .toEqual([['mirror', false], ['tower', false], ['tower', false], ['rift', false]]);
});

it('the line under the compass sends nobody to a place that sleeps: on the Ember Rift it names the heart at home, and nothing in a land under a law', () => {
  const { x, z, floor } = sitesHere().rift as unknown as { x: number; z: number; floor: number }, S = useGameStore.getState;
  useGameStore.setState({ playerPosition: { x, y: floor + 2, z }, missionHere: 'rift' });
  expect(S().missionViews!.open(S())).toBe(true);
  story.away = 'winter';
  try { expect(S().missionViews!.open(S())).toBe(false); } finally { story.away = null; }
});
