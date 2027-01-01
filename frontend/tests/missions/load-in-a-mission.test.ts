// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { installMissions } from '../../src/missions/missions.ts';
import { story } from '../../src/game/road.ts';
import { isWorldFrozenNow } from '../../src/game/worldClock.ts';
import { sitesHere } from '../../src/missions/ward.ts';
import { useGameStore } from '../../src/store/useGameStore';

it('a load in the tower has its scene though Start was pressed before the world was there: the game waits for the load, and the load for the scene', () => {
  const { x, y, z } = sitesHere().tower!, at = { x, y: y + 2, z }, here = () => useGameStore.getState().missionHere;
  vi.useFakeTimers();
  installMissions();
  useGameStore.setState({ gameStarted: true, isAlive: true, isSpawnChunkLoaded: true, worldDrawn: false, playerPosition: at });
  expect(isWorldFrozenNow()).toBe(true);
  vi.advanceTimersByTime(600);
  expect(here(), 'in a pause the missions stand still').toBe(null);
  useGameStore.setState({ resumeSpawn: at });
  vi.advanceTimersByTime(600);
  expect(here()).toBe('tower');
  vi.useRealTimers();
});

it('the line under the compass sends nobody to a place that sleeps: on the Ember Rift it names the heart at home, and nothing in a land under a law', () => {
  const { x, z, floor } = sitesHere().rift as unknown as { x: number; z: number; floor: number }, S = useGameStore.getState;
  useGameStore.setState({ playerPosition: { x, y: floor + 2, z }, missionHere: 'rift' });
  expect(S().missionViews!.open(S())).toBe(true);
  story.away = 'winter';
  try { expect(S().missionViews!.open(S())).toBe(false); } finally { story.away = null; }
});
