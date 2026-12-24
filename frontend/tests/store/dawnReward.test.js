// @vitest-environment jsdom
// What a night lived through pays, once.
import { describe, it, expect, beforeEach } from 'vitest';
import { dawnReward } from '../../src/game/dayNight.js';
import { FIRST_BLOOD_NIGHT } from '../../src/game/bloodMoon.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

describe('store.grantDawnReward — grants XP + coins + one loot drop', () => {
  beforeEach(() => useGameStore.setState({
    level: 1, currentXP: 0, totalXP: 0,
    attributes: { strength: 10, agility: 10, intellect: 10, armor: 0, attributePoints: 0 },
    equipment: { head: null, chest: null, boots: null, weapon: null, offhand: null },
    coins: 0, nightCount: 0, lastRewardedNight: 0,
    inventory: { blocks: {}, tools: {}, magic: {} },
  }));

  it('grants the scaled XP, coins, and exactly one guaranteed loot item (night 3)', () => {
    const expected = dawnReward(3);
    const before = useGameStore.getState().totalXP;
    useGameStore.getState().grantDawnReward(3);
    const s = useGameStore.getState();
    expect(s.totalXP).toBe(before + expected.xp);              // XP granted
    expect(s.coins).toBe(expected.coins);                      // coins granted
    expect(s.inventory.blocks[expected.lootItem]).toBe(1);     // one loot drop
  });

  it('pays no coins for getting through a blood moon: its monsters carried them', () => {
    useGameStore.setState({ worldSeed: 7 });
    const r = useGameStore.getState().grantDawnReward(FIRST_BLOOD_NIGHT);
    expect(r).toMatchObject({ xp: dawnReward(FIRST_BLOOD_NIGHT).xp, coins: 0, lootItem: dawnReward(FIRST_BLOOD_NIGHT).lootItem });
    expect(useGameStore.getState().coins).toBe(0);
    useGameStore.getState().grantDawnReward(FIRST_BLOOD_NIGHT + 1);
    expect(useGameStore.getState().coins, 'the next, ordinary night paid nothing').toBe(dawnReward(FIRST_BLOOD_NIGHT + 1).coins);
  });

  it('is once-per-night: a second grant for the same (or lower) night is a no-op returning null', () => {
    const item = dawnReward(1).lootItem;
    const first = useGameStore.getState().grantDawnReward(1);
    expect(first).not.toBeNull();
    expect(useGameStore.getState().inventory.blocks[item]).toBe(1);
    expect(useGameStore.getState().coins).toBe(dawnReward(1).coins);

    const second = useGameStore.getState().grantDawnReward(1);
    expect(second).toBeNull();
    expect(useGameStore.getState().inventory.blocks[item]).toBe(1); // no stack
    expect(useGameStore.getState().coins).toBe(dawnReward(1).coins); // no double coins
  });

  it('grants a HIGHER night after a lower one (monotonic progression) + tracks lastRewardedNight', () => {
    useGameStore.getState().grantDawnReward(1);
    const r2 = useGameStore.getState().grantDawnReward(2);
    expect(r2).not.toBeNull();
    expect(r2.xp).toBe(dawnReward(2).xp);
    expect(useGameStore.getState().lastRewardedNight).toBe(2);
  });
});
