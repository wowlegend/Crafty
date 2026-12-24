// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { EQUIPMENT_STATS } from '../../src/game/equipment.ts';
import { gearStatRows } from '../../src/game/gearCompare.js';

beforeEach(() => {
  useGameStore.setState({
    inventory: { blocks: {}, magic: {}, tools: {} },
    equipment: { head: null, chest: null, weapon: null, offhand: null, feet: null },
    attributes: { strength: 10, agility: 10, intellect: 10, armor: 0, attributePoints: 0 },
  });
});
afterEach(cleanup);

describe('gearStatRows — the comparison is over the UNION of both stat sets', () => {
  it('reports a stat the swap would LOSE, which the old row list omitted entirely', () => {
    const rows = gearStatRows(EQUIPMENT_STATS['Iron Helmet'], EQUIPMENT_STATS['Golden Crown']);
    const intellect = rows.find((r) => r.key === 'intellect');
    expect(intellect, 'intellect is missing from the comparison — the loss is invisible again').toBeTruthy();
    expect(intellect.value, 'the Iron Helmet grants no intellect').toBe(0);
    expect(intellect.active, 'the Golden Crown grants 10').toBe(10);
    expect(intellect.diff, 'the panel would not tell the player they lose 10 intellect').toBe(-10);
  });
});

describe('the inspector RENDERS the loss, not just computes it', () => {
  /** Hover an inventory tile to open the inspector on it. */
  const hover = (item) => {
    const tile = document.querySelector(`[data-item="${item}"]`);
    expect(tile, `no inventory tile for "${item}"`).toBeTruthy();
    fireEvent.focus(tile);
  };

  it('hovering an Iron Helmet while wearing a Golden Crown shows the intellect loss on screen', () => {
    // The exact case from the finding, driven through the real panel.
    useGameStore.setState({
      inventory: { blocks: { 'Iron Helmet': 1 }, magic: {}, tools: {} },
      equipment: { head: 'Golden Crown', chest: null, weapon: null, offhand: null, feet: null },
    });
    render(<Inventory onClose={() => {}} />);
    hover('Iron Helmet');

    const row = screen.getByTestId('gear-stat-intellect');
    expect(row, 'the intellect row is absent — the player still cannot see what the swap costs').toBeTruthy();
    expect(row.textContent).toContain('-10');
  });

  it('a weapon says first how hard it would hit, and wearing it hits that hard', () => {
    // Stormcaller has two less strength than the Diamond Sword and a blade of its own worth ten more: the card said only the minus.
    useGameStore.setState({ inventory: { blocks: { Stormcaller: 1 }, magic: {}, tools: {} }, equipment: { ...useGameStore.getState().equipment, weapon: 'Diamond Sword' } });
    const { container } = render(<Inventory onClose={() => {}} />);
    hover('Stormcaller');
    const card = container.querySelector('[data-testid^="gear-stat-"]').querySelector('[data-diff]');
    expect(Number(card.dataset.diff)).toBeGreaterThan(0);
    const promised = card.querySelector('b').textContent;
    fireEvent.click(screen.getByTestId('item-act'));
    expect(useGameStore.getState().equipment.weapon).toBe('Stormcaller');
    expect(container.querySelector('.fighter .stats b').textContent).toBe(promised);
  });

  it('a plain block still gets the non-gear card rather than an empty stat list', () => {
    // The other branch, so "shows rows" cannot be satisfied by showing rows for everything.
    useGameStore.setState({ inventory: { blocks: { stone: 4 }, magic: {}, tools: {} } });
    const { container } = render(<Inventory onClose={() => {}} />);
    hover('stone');
    expect(container.querySelectorAll('[data-testid^="gear-stat-"]').length).toBe(0);
  });
});
