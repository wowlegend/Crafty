import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { blightHeartSite } from '../world/blightHeart.js';
import { makeRematches } from './rematch.ts';
import type { MissionDeps } from './types.ts';
import type { GameState } from '../store/gameState.ts';

const { getState, setState } = useGameStore;
const told = () => (getState().missions?.rematch as { told?: boolean } | undefined)?.told === true;

describe('the slain dragon\'s stone', () => {
  const stones = makeRematches({ getState, setState } as MissionDeps<GameState>, () => []);
  beforeEach(() => {
    const lair = blightHeartSite();
    setState({ missions: {}, gameWon: true, bossDefeated: true, bossTier: 1, bossActive: false, dragonCalled: false, dragonDying: true,
      victoryPending: false, getMobGroundLevel: () => 20, gameCamera: null, playerPosition: { x: lair.x, y: 21, z: lair.z } });
  });
  afterEach(() => setState(useGameStore.getInitialState(), true));

  it('stands, and is spoken of, only once the dragon has died and VICTORY has been seen', () => {
    stones.tick();
    expect(stones.stones()).toEqual([]);
    expect(told()).toBe(false);
    setState({ dragonDying: false, victoryPending: true });
    stones.tick();
    expect(told()).toBe(false);
    setState({ victoryPending: false });
    stones.tick();
    expect(stones.stones().map((s) => s.id)).toEqual(['dragon']);
    expect(told()).toBe(true);
  });
});
