// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Inventory } from '../../src/ui/GamePanels.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// Real consumable-Use wiring (the GamePanels handler at handleConsume): the audit flagged
// "consumable Use -> heal/destroy never E2E'd". This renders the REAL
// Inventory panel, clicks Use on a Health Potion, and asserts the player healed + one potion consumed.
const ORIGINAL_INV = useGameStore.getState().inventory;

beforeEach(() => {
  useGameStore.setState({
    playerHealth: 10,
    maxHealth: 100,
    inventory: { blocks: { 'Health Potion': 2 }, tools: {}, magic: {} },
  });
});
afterEach(() => {
  cleanup();
  useGameStore.setState({ inventory: ORIGINAL_INV });
});

describe('inventory consumable Use (jsdom) — heal + decrement', () => {
  it('clicking Use on a Health Potion heals +30 and removes one', () => {
    render(<Inventory onClose={() => {}} />);
    expect(useGameStore.getState().playerHealth).toBe(10);
    expect(useGameStore.getState().inventory.blocks['Health Potion']).toBe(2);

    const useButtons = screen.getAllByRole('button', { name: /^use$/i });
    expect(useButtons.length).toBeGreaterThan(0);
    fireEvent.click(useButtons[0]);

    const after = useGameStore.getState();
    expect(after.playerHealth).toBe(40); // +30 (CONSUMABLE_EFFECTS['Health Potion'].heal)
    expect(after.inventory.blocks['Health Potion']).toBe(1); // exactly one consumed
  });
});

// A potion whose whole effect the cap would clamp away is refused, not spent (registry AUDIT:numeric:potion-spent-at-full):
// at full health or mana, Use spent it for nothing and said nothing. Below the cap it still applies and is spent.
//
// Mutation-Proof: see the commit trailer.
describe('inventory consumable Use at the cap (jsdom) — refused and said, never spent for nothing', () => {
  let notes;
  let clock = 1e9;
  beforeEach(() => {
    notes = [];
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 5000)); // every notice past the deny toast's throttle
    useGameStore.setState({ addNotification: (text, type) => notes.push({ text, type }), isAlive: true });
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const use = (potion) => {
    render(<Inventory onClose={() => {}} />);
    const row = screen.getAllByRole('button', { name: /^use$/i });
    expect(row.length, `SETUP: the bag shows no Use button for the ${potion}`).toBe(1);
    fireEvent.click(row[0]);
  };

  it.each([
    ['Health Potion', { playerHealth: 100, maxHealth: 100 }, 'playerHealth'],
    ['Mana Potion', { mana: 100, maxMana: 100 }, 'mana'],
  ])('a %s at full keeps the potion and raises one notice', (potion, full, field) => {
    useGameStore.setState({ ...full, inventory: { blocks: { [potion]: 2 }, tools: {}, magic: {} } });
    use(potion);
    const s = useGameStore.getState();
    expect({ count: s.inventory.blocks[potion], value: s[field], notices: notes.length },
      `a ${potion} at full was spent for nothing, or refused in silence`).toEqual({ count: 2, value: 100, notices: 1 });
    expect(notes[0].type, 'the refusal is not a denial notice').toBe('warn');
    expect(notes[0].text, 'the refusal does not say the potion is kept because the player is already full').toBe('Already full: keep it for later');
  });

  it.each([
    ['Health Potion', { playerHealth: 90, maxHealth: 100 }, 'playerHealth'],
    ['Mana Potion', { mana: 90, maxMana: 100 }, 'mana'],
  ])('a %s just below full is drunk: it applies to the cap and is spent', (potion, below, field) => {
    useGameStore.setState({ ...below, inventory: { blocks: { [potion]: 2 }, tools: {}, magic: {} } });
    use(potion);
    const s = useGameStore.getState();
    expect({ count: s.inventory.blocks[potion], value: s[field], notices: notes.length },
      `a ${potion} below the cap was not drunk`).toEqual({ count: 1, value: 100, notices: 0 });
  });
});

// A TAP ON THE TILE ACTS ON WHAT THE ITEM IS (AUDIT:ultra-1101:4-ui-1). A tap on a potion's tile made it the build block
// and closed the bag, and Use showed only on hover, so a touch player could not drink one. Now a potion's tile drinks it,
// a block's tile selects it and closes the bag, and anything else (a Dragon Scale) only shows its card, the bag open.
// Use is drawn on the tile at rest, not on hover.
//
// Mutation-Proof: T1 a potion tile selects instead of drinking -> "a tap on a Health Potion"; T2 a non-placeable tile
// selects and closes -> "a Dragon Scale"; T3 Use hidden until hover again -> "Use is drawn at rest"
describe('a tap on a bag tile acts on what the item is', () => {
  const tap = (name) => {
    const onClose = vi.fn();
    render(<Inventory onClose={onClose} />);
    fireEvent.click(document.querySelector(`[title="${name}"]`));
    return onClose;
  };
  it('a tap on a Health Potion drinks it, selects nothing and leaves the bag open', () => {
    useGameStore.setState({ playerHealth: 10, maxHealth: 100, selectedBlock: 'dirt', inventory: { blocks: { 'Health Potion': 2 }, tools: {}, magic: {} } });
    const onClose = tap('Health Potion');
    const s = useGameStore.getState();
    expect({ health: s.playerHealth, left: s.inventory.blocks['Health Potion'], block: s.selectedBlock, closed: onClose.mock.calls.length })
      .toEqual({ health: 40, left: 1, block: 'dirt', closed: 0 });
  });
  it('a Dragon Scale, which cannot be placed, is neither selected nor closes the bag', () => {
    useGameStore.setState({ selectedBlock: 'dirt', inventory: { blocks: { 'Dragon Scale': 1 }, tools: {}, magic: {} } });
    const onClose = tap('Dragon Scale');
    expect({ block: useGameStore.getState().selectedBlock, closed: onClose.mock.calls.length }).toEqual({ block: 'dirt', closed: 0 });
  });
  it('CONTROL: a block is selected and the bag closes', () => {
    useGameStore.setState({ selectedBlock: 'dirt', inventory: { blocks: { stone: 5 }, tools: {}, magic: {} } });
    const onClose = tap('stone');
    expect({ block: useGameStore.getState().selectedBlock, closed: onClose.mock.calls.length }).toEqual({ block: 'stone', closed: 1 });
  });
  it('Use is drawn at rest, not only on hover', () => {
    useGameStore.setState({ inventory: { blocks: { 'Health Potion': 1 }, tools: {}, magic: {} } });
    render(<Inventory onClose={() => {}} />);
    const holder = screen.getByRole('button', { name: /^use$/i }).parentElement;
    expect(holder.classList.contains('hidden'), `Use is hidden until hover: ${holder.className}`).toBe(false);
  });
});
