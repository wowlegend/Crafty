// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Inventory } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { playerBlow } from '../../src/combat/damage.ts';
import { QUICK_SHARE } from '../../src/powers/elements.ts';
import { drink } from '../../src/player/useUp.ts';

// Real consumable-Use wiring (the GamePanels handler at handleConsume): the audit flagged
// "consumable Use -> heal/destroy never E2E'd". This renders the REAL
// Inventory panel, clicks Use on a Health Potion, and asserts the player healed + one potion consumed.
/** Look at `item`, then press the button its card shows. */
const pressUse = (item, label = 'Use') => {
  fireEvent.focus(document.querySelector(`[data-item="${item}"]`));
  const button = screen.getByTestId('item-act');
  expect(button.textContent, `SETUP: the ${item} is not one to use`).toBe(label);
  fireEvent.click(button);
};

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
  it('clicking Use on a Health Potion heals +30, removes one and is heard', () => {
    const heard = [];
    useGameStore.setState({ playSpatialSound: (name) => heard.push(name) });
    render(<Inventory onClose={() => {}} />);
    expect(useGameStore.getState().playerHealth).toBe(10);
    expect(useGameStore.getState().inventory.blocks['Health Potion']).toBe(2);

    pressUse('Health Potion');

    const after = useGameStore.getState();
    expect(after.playerHealth).toBe(40); // +30 (CONSUMABLE_EFFECTS['Health Potion'].heal)
    expect(after.inventory.blocks['Health Potion']).toBe(1); // exactly one consumed
    expect(heard).toEqual(['drink']);
    useGameStore.setState({ playSpatialSound: null });
  });
});

it('under a finger the first tap on a potion looks at it, and the second drinks it', () => {
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
  render(<Inventory onClose={() => {}} />);
  const tile = document.querySelector('[data-item="Health Potion"]'), left = () => useGameStore.getState().inventory.blocks['Health Potion'];
  // A tap as Chrome makes one: the press gives the button the focus unless it is refused, and then comes the click.
  const tap = () => { if (fireEvent.mouseDown(tile)) fireEvent.focus(tile); fireEvent.click(tile); };
  tap();
  expect([screen.getByTestId('item-act').textContent, left()]).toEqual(['Use', 2]);
  tap();
  expect(left()).toBe(1);
  delete navigator.maxTouchPoints;
});

// A potion whose whole effect the cap would clamp away is refused, not spent (registry AUDIT:numeric:potion-spent-at-full):
// at full health or mana, Use spent it for nothing and said nothing. Below the cap it still applies and is spent.
// The button says so: a notice waits under the menu, where nobody sees it.
describe('inventory consumable Use at the cap (jsdom) — refused and said, never spent for nothing', () => {
  const use = (potion, label) => {
    render(<Inventory onClose={() => {}} />);
    pressUse(potion, label);
  };

  it.each([
    ['Health Potion', { playerHealth: 100, maxHealth: 100 }, 'playerHealth'],
    ['Mana Potion', { mana: 100, maxMana: 100 }, 'mana'],
  ])('a %s at full says to keep it, and is kept', (potion, full, field) => {
    useGameStore.setState({ ...full, inventory: { blocks: { [potion]: 2 }, tools: {}, magic: {} } });
    use(potion, 'Already full: keep it for later');
    const s = useGameStore.getState();
    expect({ count: s.inventory.blocks[potion], value: s[field] }, `a ${potion} at full was spent for nothing`).toEqual({ count: 2, value: 100 });
  });

  it.each([
    ['Health Potion', { playerHealth: 90, maxHealth: 100 }, 'playerHealth'],
    ['Mana Potion', { mana: 90, maxMana: 100 }, 'mana'],
  ])('a %s just below full is drunk: it applies to the cap and is spent', (potion, below, field) => {
    useGameStore.setState({ ...below, inventory: { blocks: { [potion]: 2 }, tools: {}, magic: {} } });
    use(potion);
    const s = useGameStore.getState();
    expect({ count: s.inventory.blocks[potion], value: s[field] }, `a ${potion} below the cap was not drunk`).toEqual({ count: 1, value: 100 });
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
    // The first tap looks at it, the second acts (jsdom is a touch device to the game).
    const tile = () => document.querySelector(`[data-item="${name}"]`);
    fireEvent.click(tile());
    fireEvent.click(tile());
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
});

it('one press in a fight drinks the potion that is needed, and a second tap of it is no second potion', () => {
  const blocks = () => useGameStore.getState().inventory.blocks;
  useGameStore.setState({ isAlive: true, playerHealth: 40, maxHealth: 100, mana: 5, maxMana: 100, inventory: { blocks: { 'Health Potion': 2, 'Mana Potion': 1 }, tools: {}, magic: {} } });
  drink(); drink();
  expect([useGameStore.getState().playerHealth, blocks()['Health Potion'], blocks()['Mana Potion']]).toEqual([70, 1, 1]);
});

describe('the numbers in the bag', () => {
  it('the spell in hand hits as hard as the blade, and a fifth harder under a Golden Crown', () => {
    const says = () => { const { container, unmount } = render(<Inventory onClose={() => {}} />); const n = [...container.querySelectorAll('.stats b')].map((b) => b.textContent); unmount(); return Number(n[1]); };
    useGameStore.setState({ activeSpell: 'iceball', level: 6 });
    const blow = playerBlow(useGameStore.getState()) * QUICK_SHARE.frost; // powers-in-play.test.jsx: what it takes
    expect(says()).toBe(Math.round(blow));
    useGameStore.setState({ equipment: { ...useGameStore.getState().equipment, helmet: 'Golden Crown' } });
    expect(says()).toBe(Math.round(blow * 1.2));
  });
});
