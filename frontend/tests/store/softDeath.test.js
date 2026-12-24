// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { wornAdds } from '../../src/game/relics.js';

const KNOWN = {
  level: 7,
  currentXP: 42,
  totalXP: 1337,
  equipment: { head: 'Iron Helmet', chest: null, boots: null, weapon: 'Diamond Sword', offhand: 'Iron Shield', relic: 'Ember Fang' },
  binds: 2,
  coins: 250,
  inventory: { blocks: { grass: 64, 'Iron Sword': 1, Emerald: 5, Lodestone: 1 }, tools: { pickaxe: 1 }, magic: {} },
};

describe('a death costs nothing', () => {
  beforeEach(() => {
    useGameStore.setState({
      ...structuredClone(KNOWN),
      maxHealth: 200, playerHealth: 30,
      maxMana: 150, mana: 12,
      isAlive: true,
      _spawnTime: 0,
      damageLockouts: {},
      isPlayerInvincible: () => false,
    });
  });

  it('the player rises whole, with their level, their bag, what they wear and their coins', () => {
    const store = useGameStore.getState();
    const longer = wornAdds(store, 'roarSec');
    expect(longer, 'SETUP: the relic does not lengthen the roar').toBeGreaterThan(0);
    store.damagePlayer(9999, 'test-lethal');
    expect(useGameStore.getState().isAlive).toBe(false);
    useGameStore.getState().respawn();

    const s = useGameStore.getState();

    expect(s.isAlive).toBe(true);
    expect(s.playerHealth).toBe(s.maxHealth);
    expect(s.mana).toBe(s.maxMana);

    expect(s.level).toBe(KNOWN.level);
    expect(s.currentXP).toBe(KNOWN.currentXP);
    expect(s.totalXP).toBe(KNOWN.totalXP);
    expect(s.binds).toBe(2);
    expect(wornAdds(s, 'roarSec'), 'a death changed what the relic does').toBe(longer);

    expect(s.equipment).toEqual(KNOWN.equipment);

    expect(s.inventory).toEqual(KNOWN.inventory);

    expect(s.coins).toBe(KNOWN.coins);
  });
});
