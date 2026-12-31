// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

const ORIGINAL_INV = useGameStore.getState().inventory;
const ORIGINAL_EQUIP = useGameStore.getState().equipment;

beforeEach(() => {
  useGameStore.setState({
    inventory: { blocks: { 'Iron Sword': 1 }, tools: {}, magic: {} },
    equipment: {},
  });
});
afterEach(() => {
  cleanup();
  useGameStore.setState({ inventory: ORIGINAL_INV, equipment: ORIGINAL_EQUIP });
});

describe('inventory equip (jsdom)', () => {
  it('a press on a gear tile wears it', () => {
    render(<Inventory onClose={() => {}} />);
    const tile = document.querySelector('[data-item="Iron Sword"]');
    expect(tile, 'the gear tile is not rendered, so this test proves nothing').toBeTruthy();
    fireEvent.click(tile); // a finger's first tap looks
    fireEvent.click(tile);
    const equipped = Object.values(useGameStore.getState().equipment || {});
    expect(equipped, 'clicking the gear tile did not equip it').toContain('Iron Sword');
  });

  describe('a double press wears one thing', () => {
    const S = () => useGameStore.getState();
    // With a mouse, which acts at the first press (jsdom is a touch device to the game).
    beforeEach(() => { vi.useFakeTimers(); fireEvent.click(document.body, { clientX: 1, clientY: 1 }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true }); });
    afterEach(() => { vi.useRealTimers(); delete navigator.maxTouchPoints; });

    it('on the card: the button that was Wear is Take off under the second press', () => {
      render(<Inventory onClose={() => {}} />);
      const press = () => fireEvent.click(screen.getByTestId('item-act'), { clientX: 900, clientY: 500 });
      fireEvent.focus(document.querySelector('[data-item="Iron Sword"]'));
      press(); press();
      expect(S().equipment.weapon, 'the second press took it off again').toBe('Iron Sword');
      act(() => { vi.advanceTimersByTime(500); });
      press();
      expect(S().equipment.weapon, 'a press a moment later does not take it off').toBe(null);
    });

    it.each([
      ['the blade it replaced', { weapon: 'Iron Sword' }, { 'Militia Sword': 1 }],
      ['the potion that comes up as the shelf empties', {}, { 'Militia Sword': 1, 'Health Potion': 1 }],
    ])('on the shelf: %s stands there under the second press', (_, equipment, blocks) => {
      useGameStore.setState({ equipment, inventory: { blocks, tools: {}, magic: {} }, playerHealth: 10 });
      render(<Inventory onClose={() => {}} />);
      const press = () => fireEvent.click(document.querySelector('.bag-item'), { clientX: 400, clientY: 200 });
      press();
      expect(document.querySelector('.bag-item'), 'SETUP: nothing came up in its place').toBeTruthy();
      press();
      expect([S().equipment.weapon, S().playerHealth]).toEqual(['Militia Sword', 10]);
    });
  });
});
