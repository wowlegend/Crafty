import { describe, it, expect } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { deriveMaxStats, levelAttributes } from '../../src/game/progression.js';

// A new store is a new player's first minute: its caps are the level's own, the same the first equip, level-up or load
// derives, and the bars start full, so nothing jumps at the first recompute.
describe('a fresh store', () => {
  it('starts at level 1\'s derived health and mana, full', () => {
    const s = useGameStore.getInitialState();
    const want = deriveMaxStats(1, levelAttributes(1));
    expect(s.level).toBe(1);
    expect(Object.values(s.equipment).every((v) => v == null), 'SETUP: a fresh store wears gear').toBe(true);
    expect({ maxHealth: s.maxHealth, maxMana: s.maxMana }).toEqual(want);
    expect({ playerHealth: s.playerHealth, mana: s.mana }).toEqual({ playerHealth: want.maxHealth, mana: want.maxMana });
  });
});
