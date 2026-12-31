// An open world that was drawn before seeds said whether a world has warm springs (world/worldSeed.ts): it had them, and people have built beside them.
import { expect, it } from 'vitest';
import { openWorld } from '../../src/open/leader.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { CARVED, SPRINGS } from '../../src/world/worldSeed.ts';

it('a world that is woken keeps the warm springs it was opened with, whatever its seed says', () => {
  openWorld({ seed: 1337 + CARVED, cells: [], chests: [] }, 1).stop('closed');
  expect(useGameStore.getState().worldSeed).toBe(1337 + CARVED + SPRINGS);
});
