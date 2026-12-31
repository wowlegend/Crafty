// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { renderHook, render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { useTreasureChests } from '../../src/drops/useTreasureChests.js';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { GameMethods } from '../../src/GameMethods';
import { pour } from '../../src/drops/pour.ts';
import { consumeEffect } from '../../src/game/consumables.js';

// These cases pin a roll through Math.random; the game draws from its seeded streams (src/game/simRandom.js),
// so route those streams back to Math.random here.
// Everything a chest can hold that is no relic, in one chest.
const HELD = vi.hoisted(() => ['Health Potion', 'Mana Potion', 'Diamond', 'Golden Crown', 'Star Fragment']);
vi.mock('../../src/drops/chestFind.ts', async (load) => ({ ...await load(), findIn: () => ({ coins: 0, items: HELD, relic: false, crate: false }) }));
vi.mock('../../src/game/simRandom.js', () => ({ simStream: () => () => Math.random(), simSeed: () => 0, pinSimRolls: () => {} }));

/**
 * THE XP A CHEST ITEM PAYS OVER ITS LIFE: the pickup every chest item pays, plus its own XP once, when it is Used
 * (DECISIONS 2026-10-31, lane L7; registry AUDIT:numeric:xp-token-pays-twice).
 *
 * A chest's XP tokens (Star Fragment, Golden Crown) dropped carrying their own XP as the pickup's, and the bag's
 * Use paid it again: a Golden Crown was worth 400 XP, and the choice its design names, wear it or cash it in, cost
 * nothing. The ledger follows each thing a chest holds through the real chest (useTreasureChests openChest)
 * to the drop it spawns, then through the real Inventory's Use; the pickup half is the drop's XP, which
 * systems/LootSystem.jsx grants as it is collected. Each item must pay the pickup a Health Potion pays (the reference: a
 * potion carries no XP of its own) plus what game/consumables.js declares for it on Use, and nothing more.
 *
 * WHAT THIS DOES NOT CHECK: LootSystem's collection itself (tests/gates/pools-with-lifetimes-gates.test.jsx counts what
 * a pickup grants), a mob kill's drops (their XP is the kill's, in LOOT_TABLES), a shrine chest's banking (the same
 * per-item pickup, granted at once).
 *
 * Mutation-Proof: see the commit trailer.
 */

let drops, granted;
beforeEach(() => {
  vi.useFakeTimers();
  drops = [];
  granted = [];
  useGameStore.setState({
    playerPosition: { x: 0, y: 60, z: 0 }, getMobGroundLevel: () => 64, addNotification: () => {},
    isAlive: true, playerHealth: 50, maxHealth: 100, mana: 50, maxMana: 100,
  });
  GameMethods.pour = pour;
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
  it('every thing in a chest: the pickup a potion pays, plus the XP consumables.js declares for it, and no more', () => {
    const { result } = renderHook(() => useTreasureChests());
    const chest = result.current.chests[0];
    expect(chest, 'SETUP: the hook spawned no chest to open').toBeDefined();
    act(() => { result.current.openChest(chest.id); });
    expect(drops.map((d) => d.item).sort(), 'SETUP: the chest did not drop every row').toEqual([...HELD].sort());
    const pickupOf = Object.fromEntries(drops.map((d) => [d.item, d.xp]));
    const reference = pickupOf['Health Potion'];
    expect(reference, 'SETUP: a potion\'s pickup pays no XP, so the reference is empty').toBeGreaterThan(0);

    const ledger = {};
    for (const item of HELD) {
      cleanup();
      granted.length = 0;
      useGameStore.setState({ inventory: { blocks: { [item]: 1 }, tools: {}, magic: {} } });
      render(<Inventory onClose={() => {}} />);
      fireEvent.focus(document.querySelector(`[data-item="${item}"]`));
      const use = screen.queryByRole('button', { name: /^(use|give it up for 200 xp)$/i });
      expect(!!use, `the bag's Use for a ${item}`).toBe(item !== 'Diamond'); // Mara's, not XP
      if (use) fireEvent.click(use);
      const onUse = granted.reduce((n, g) => n + g.xp, 0);
      ledger[item] = { pickup: pickupOf[item], onUse, life: pickupOf[item] + onUse };
    }
    const tokens = HELD.filter((item) => consumeEffect(item)?.xp > 0);
    expect(tokens.length, 'SETUP: the chest table holds no XP token').toBe(2);
    const expected = Object.fromEntries(HELD.map((item) => {
      const own = consumeEffect(item)?.xp || 0;
      return [item, { pickup: reference, onUse: own, life: reference + own }];
    }));
    expect(ledger, 'a chest item pays more or less over its life than the chest\'s pickup plus its own XP once').toEqual(expected);
  });
});
