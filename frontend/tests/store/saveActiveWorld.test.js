// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { ecs } from '../../src/ecs/world.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { readWorld, getActiveWorldId } from '../../src/game/worldSaves.js';

describe('store.saveActiveWorld', () => {
  beforeEach(() => { localStorage.clear(); useGameStore.setState({ level: 7, currentXP: 5, totalXP: 1200, _sessionWorldId: null, _slotSavedAt: null }); });

  it('writes the full save blob to the active world slot', () => {
    useGameStore.getState().saveActiveWorld({ x: 1, y: 2, z: 3 });
    const id = getActiveWorldId();
    expect(id).toBeTruthy();
    const blob = readWorld(id);
    expect(blob.version).toBe(2);
    expect(blob.progression.level).toBe(7);
    expect(blob.player_data.position).toEqual({ x: 1, y: 2, z: 3 });
  });

  // What a hard kill had thrown out was lost when the page closed before it was picked up; walked away from, it was banked.
  it('counts what lies about for the player: things into the bag, coins into the purse, wisps to their level', () => {
    const s = () => useGameStore.getState(), blocks = s().inventory.blocks;
    useGameStore.setState({ coins: 10, currentXP: 0, totalXP: 500, inventory: { ...s().inventory, blocks: { ...blocks, Diamond: 1 } } });
    const pile = [{ isLootDrop: true, item: 'Diamond', xp: 10 }, { isLootDrop: true, item: 'Iron Helmet', xp: 5 }, { isXPOrb: true, amount: 25 }, { isXPOrb: true, coin: true, amount: 7 }]
      .map((e, id) => ecs.add({ id, position: { x: 0, y: 0, z: 0 }, ...e }));
    s().saveActiveWorld({ x: 0, y: 60, z: 0 });
    expect([s().coins, s().inventory.blocks.Diamond], 'the game itself is not paid by a save').toEqual([10, 1]);
    for (const e of pile) ecs.remove(e);
    s().loadWorldData(readWorld(getActiveWorldId()));
    expect([s().coins, s().inventory.blocks.Diamond, s().inventory.blocks['Iron Helmet'], s().totalXP]).toEqual([17, 2, 1, 540]);
    s().saveActiveWorld({ x: 0, y: 60, z: 0 });
    s().loadWorldData(readWorld(getActiveWorldId()));
    expect([s().coins, s().totalXP], 'and once').toEqual([17, 540]);
  });
});
