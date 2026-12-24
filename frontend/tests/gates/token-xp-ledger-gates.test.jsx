// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { renderHook, render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { useTreasureChests } from '../../src/drops/useTreasureChests.js';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { GameMethods } from '../../src/GameMethods';
import { CHEST_LOOT } from '../../src/data/lootTables.js';
import { consumeEffect } from '../../src/game/consumables.js';

// The game draws from its seeded streams: here from Math.random, which the case pins.
vi.mock('../../src/game/simRandom.js', () => ({ simStream: () => () => Math.random(), simSeed: () => 0, pinSimRolls: () => {} }));

// A chest's token pays the pickup any chest item pays, and its own XP once, when it is used: it paid it twice, and wearing a Golden
// Crown or cashing it in was no choice.
let drops, granted;
beforeEach(() => {
  vi.useFakeTimers();
  drops = [];
  granted = [];
  useGameStore.setState({
    playerPosition: { x: 0, y: 60, z: 0 }, getMobGroundLevel: () => 64, addNotification: () => {},
    isAlive: true, playerHealth: 50, maxHealth: 100, mana: 50, maxMana: 100,
  });
  GameMethods.spawnLootDrop = (item, xp) => drops.push({ item, xp });
  GameMethods.grantXP = (xp, why) => granted.push({ xp, why });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete GameMethods.spawnLootDrop;
  delete GameMethods.grantXP;
});

describe('a chest item pays the chest\'s pickup, then its own XP once when Used', () => {
  it('every CHEST_LOOT row: the pickup a potion pays, plus the XP consumables.js declares for it, and no more', () => {
    // Every row rolled: the chest's draws all come up under every chance.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { result } = renderHook(() => useTreasureChests());
    const chest = result.current.chests[0];
    expect(chest, 'SETUP: the hook spawned no chest to open').toBeDefined();
    act(() => { result.current.openChest(chest.id); });
    expect(drops.map((d) => d.item).sort(), 'SETUP: the chest did not drop every row').toEqual(CHEST_LOOT.map((r) => r.item).sort());
    const pickupOf = Object.fromEntries(drops.map((d) => [d.item, d.xp]));
    const reference = pickupOf['Health Potion'];
    expect(reference, 'SETUP: a potion\'s pickup pays no XP, so the reference is empty').toBeGreaterThan(0);

    const ledger = {};
    for (const row of CHEST_LOOT) {
      cleanup();
      granted.length = 0;
      useGameStore.setState({ inventory: { blocks: { [row.item]: 1 }, tools: {}, magic: {} } });
      render(<Inventory onClose={() => {}} />);
      fireEvent.focus(document.querySelector(`[data-item="${row.item}"]`));
      const use = screen.queryByRole('button', { name: /^use$/i });
      expect(use, `SETUP: the bag shows no Use for a ${row.item}`).toBeTruthy();
      fireEvent.click(use);
      const onUse = granted.reduce((n, g) => n + g.xp, 0);
      ledger[row.item] = { pickup: pickupOf[row.item], onUse, life: pickupOf[row.item] + onUse };
    }
    const tokens = CHEST_LOOT.filter((r) => consumeEffect(r.item)?.xp > 0);
    expect(tokens.length, 'SETUP: the chest table holds no XP token').toBe(3);
    const expected = Object.fromEntries(CHEST_LOOT.map((r) => {
      const own = consumeEffect(r.item)?.xp || 0;
      return [r.item, { pickup: reference, onUse: own, life: reference + own }];
    }));
    expect(ledger, 'a chest item pays more or less over its life than the chest\'s pickup plus its own XP once').toEqual(expected);
  });
});
