// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { ChestInventoryPanel } from '../../src/ui/ChestInventoryPanel.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// THE CHEST'S TILES, FROM A KEYBOARD AND BY EAR. They are divs, so without a role, a tab stop and a key handler only a
// pointer could move an item. And a tile says what a press does: it announced "Move 5 stone to chest" and moved one.
const INITIAL = useGameStore.getInitialState();
beforeEach(() => {
  useGameStore.setState({ inventory: { blocks: { stone: 5 }, tools: {}, magic: {} }, chests: new Map([['0_0_0', { inventory: { coal: 2 }, name: 'Wooden Chest' }]]) });
  render(<ChestInventoryPanel coords="0_0_0" onClose={() => {}} />);
});
afterEach(() => { cleanup(); useGameStore.setState(INITIAL, true); });

const NAME = { stone: 'Stone', coal: 'Coal Ore' }; // as the bag and the Forge name them
const tile = (item) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-label')?.includes(` ${NAME[item]} `));
const says = (item) => tile(item)?.getAttribute('aria-label');
const held = () => { const s = useGameStore.getState(); return { bag: s.inventory.blocks, chest: s.chests.get('0_0_0').inventory }; };

describe('chest transfer tiles', () => {
  it('Enter and Space each move the one item the tile says, both ways, and the count it says follows', () => {
    expect(tile('stone').tabIndex, 'the tile is not reachable by Tab').toBe(0);
    expect(says('stone')).toBe('Put one Stone in the chest (5 in your backpack)');
    fireEvent.keyDown(tile('stone'), { key: 'Enter' });
    expect(held()).toMatchObject({ bag: { stone: 4 }, chest: { stone: 1, coal: 2 } });
    expect(says('stone')).toBe('Put one Stone in the chest (4 in your backpack)');

    expect(says('coal')).toBe('Take one Coal Ore to your backpack (2 in the chest)');
    fireEvent.keyDown(tile('coal'), { key: ' ' });
    expect(held()).toMatchObject({ bag: { stone: 4, coal: 1 }, chest: { stone: 1, coal: 1 } });
  });

  it('no other key moves anything, and Space does not scroll the grid out from under the tile', () => {
    const before = held();
    for (const key of ['a', 'Escape', 'Tab']) fireEvent.keyDown(tile('stone'), { key });
    expect(held()).toEqual(before);
    expect(fireEvent.keyDown(tile('stone'), { key: ' ' }), 'Space would scroll the grid').toBe(false);
  });
});
