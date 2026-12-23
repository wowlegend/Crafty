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
// at full health or mana, Use spent it for nothing and said nothing. The panel says it itself: the HUD's toasts are not
// drawn while a panel is up, so a refusal raised there was never seen, or was seen after the bag had closed. Below the
// cap the potion still applies and is spent.
describe('inventory consumable Use at the cap (jsdom) — refused and said, never spent for nothing', () => {
  let toasts;
  const ORIGINAL_NOTIFY = useGameStore.getState().addNotification;
  beforeEach(() => {
    toasts = 0;
    useGameStore.setState({ addNotification: () => { toasts += 1; }, isAlive: true });
  });
  afterEach(() => { useGameStore.setState({ addNotification: ORIGINAL_NOTIFY }); });
  const use = (potion) => {
    render(<Inventory onClose={() => {}} />);
    const row = screen.getAllByRole('button', { name: /^use$/i });
    expect(row.length, `SETUP: the bag shows no Use button for the ${potion}`).toBe(1);
    fireEvent.click(row[0]);
  };
  const said = () => screen.queryByRole('alert')?.textContent ?? null;

  it.each([
    ['Health Potion', { playerHealth: 100, maxHealth: 100 }, 'playerHealth'],
    ['Mana Potion', { mana: 100, maxMana: 100 }, 'mana'],
  ])('a %s at full keeps the potion, and the panel says why', (potion, full, field) => {
    useGameStore.setState({ ...full, inventory: { blocks: { [potion]: 2, stone: 1 }, tools: {}, magic: {} } });
    use(potion);
    const s = useGameStore.getState();
    expect({ count: s.inventory.blocks[potion], value: s[field], said: said(), toasts },
      `a ${potion} at full was spent for nothing, or refused where the player cannot see it`)
      .toEqual({ count: 2, value: 100, said: 'Already full: keep it for later', toasts: 0 });
    fireEvent.mouseEnter(document.querySelector('[data-item="stone"]'));
    expect(said(), 'the refusal of a potion stands under another item').toBe(null);
  });

  it.each([
    ['Health Potion', { playerHealth: 90, maxHealth: 100 }, 'playerHealth'],
    ['Mana Potion', { mana: 90, maxMana: 100 }, 'mana'],
  ])('a %s just below full is drunk: it applies to the cap and is spent', (potion, below, field) => {
    useGameStore.setState({ ...below, inventory: { blocks: { [potion]: 2 }, tools: {}, magic: {} } });
    use(potion);
    const s = useGameStore.getState();
    expect({ count: s.inventory.blocks[potion], value: s[field], said: said() },
      `a ${potion} below the cap was not drunk`).toEqual({ count: 1, value: 100, said: null });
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
    fireEvent.click(document.querySelector(`[data-item="${name}"]`));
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

// A FINGER HAS NO HOVER, so the card about an item was never shown to one: gear went on unread and a potion was drunk by
// the tap that asked what it was. Its first tap on a thing shows the card, and the card's button does what a click does.
describe('a finger reads the card first, then acts from it', () => {
  const bag = (blocks, equipment = {}) => useGameStore.setState({ playerHealth: 10, maxHealth: 100, selectedBlock: 'dirt',
    inventory: { blocks, tools: {}, magic: {} }, equipment: { head: null, chest: null, boots: null, weapon: null, offhand: null, relic: null, ...equipment } });
  const open = () => { const onClose = vi.fn(); render(<Inventory onClose={onClose} />); return onClose; };
  /** What a browser sends for one tap: the pointer's events, then the mouse's it makes up, then the click. */
  const tap = (el) => {
    fireEvent.pointerOver(el, { pointerType: 'touch' });
    fireEvent.mouseEnter(el);
    fireEvent.click(el);
  };
  const tile = (name) => document.querySelector(`[data-item="${name}"]`);
  const button = () => screen.queryByTestId('inventory-act');
  const press = (name) => { expect(button()?.textContent, `SETUP: the card does not offer ${name}`).toBe(name); tap(button()); };
  const s = () => useGameStore.getState();

  it('a potion: the tap shows it, Use drinks it, and the card stays while one is left', () => {
    bag({ 'Health Potion': 2 });
    open();
    tap(tile('Health Potion'));
    expect({ health: s().playerHealth, left: s().inventory.blocks['Health Potion'] }, 'the first tap drank it').toEqual({ health: 10, left: 2 });
    expect(screen.getByTestId('item-use').textContent).toBe('Consumable: restores health or mana.');
    press('Use');
    expect({ health: s().playerHealth, left: s().inventory.blocks['Health Potion'] }).toEqual({ health: 40, left: 1 });
    press('Use');
    expect(s().playerHealth).toBe(70);
    expect(button(), 'the card of a potion that is gone still offers it').toBe(null);
  });

  it('gear: the card compares it, Equip wears it, and Unequip on the worn piece takes it off', () => {
    bag({ 'Iron Sword': 1 });
    open();
    tap(tile('Iron Sword'));
    expect(s().equipment.weapon, 'the first tap put it on unread').toBe(null);
    expect(screen.getByTestId('gear-stat-strength')).toBeTruthy();
    press('Equip');
    expect(s().equipment.weapon).toBe('Iron Sword');
    const worn = screen.getByTestId('weapon-slot').firstElementChild;
    tap(worn);
    expect(s().equipment.weapon, 'the first tap took it off').toBe('Iron Sword');
    press('Unequip');
    expect({ worn: s().equipment.weapon, bag: s().inventory.blocks['Iron Sword'] }).toEqual({ worn: null, bag: 1 });
  });

  it('a block: Build with it selects it and closes the bag', () => {
    bag({ stone: 5 });
    const onClose = open();
    tap(tile('stone'));
    expect({ block: s().selectedBlock, closed: onClose.mock.calls.length }, 'the first tap chose it').toEqual({ block: 'dirt', closed: 0 });
    press('Build with it');
    expect({ block: s().selectedBlock, closed: onClose.mock.calls.length }).toEqual({ block: 'stone', closed: 1 });
  });

  it('a second tap on the tile does the same, a tap on nothing puts the card away, and a mouse still acts at once', () => {
    bag({ 'Health Potion': 3, Leather: 1 });
    open();
    tap(tile('Leather'));
    expect(button(), 'Leather does nothing, so its card offers nothing').toBe(null);
    tap(tile('Health Potion'));
    tap(tile('Health Potion'));
    expect(s().playerHealth, 'the second tap did not drink it').toBe(40);
    tap(tile('Health Potion').parentElement);
    expect(button(), 'a tap beside the tiles left the card up').toBe(null);
    fireEvent.pointerOver(tile('Health Potion'), { pointerType: 'mouse' });
    fireEvent.click(tile('Health Potion'));
    expect(s().playerHealth, 'on a laptop with a touch screen, the mouse needs two clicks after a finger').toBe(70);
  });
});
