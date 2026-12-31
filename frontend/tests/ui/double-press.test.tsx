// @vitest-environment jsdom
// A double click or a double tap is one wish (input/ownPress.ts): the first press acts at once and puts something else under the finger, and
// the second must not take that unread. The page has no layout here, so every press says where it is made.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { resetInput, setActive } from '../../src/input/inputState.ts';
import { DOUBLE_MS } from '../../src/input/ownPress.ts';
import { onTap } from '../../src/input/touchTap.ts';
import { PowersPanel } from '../../src/ui/powers/PowersPanel.tsx';
import { ForgePanel } from '../../src/ui/panels/ForgePanel.tsx';
import { CratePanel } from '../../src/ui/crates/CratePanel.tsx';
import { PrizeCard, PrizeKeeper } from '../../src/ui/hud/Prize.tsx';
import { CRATE_PRICE } from '../../src/game/crates.ts';
import { atLevel, newBook } from '../../src/powers/book.ts';

vi.mock('../../src/audio/SoundManager.jsx', () => ({ useGameSounds: () => ({ playPickup() {}, playCraft() {} }) }));
const S = () => useGameStore.getState();
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (el: Element, x = 400, y = 300) => fireEvent.click(el, { clientX: x, clientY: y });
beforeEach(() => { vi.useFakeTimers(); press(document.body, 1, 1); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('three runes, and three more behind them', () => {
  const cards = () => screen.getAllByTestId(/^choice-/).filter((el) => el.className.includes('choice-card'));
  const owed = () => S().runeBook.owed.length;
  beforeEach(() => {
    useGameStore.setState({ level: 4, runeBook: atLevel(newBook(), 1, 4) }); // levels 2, 3 and 4 each owe one
    render(<PowersPanel onClose={() => {}} />);
    expect([cards().length, owed()], 'SETUP').toEqual([3, 3]);
  });

  it('a double click takes the one, and the next is taken as soon as somebody can have read it', () => {
    press(cards()[1]); pass(180);
    press(cards()[1], 404, 297);
    expect(owed()).toBe(2);
    pass(DOUBLE_MS);
    press(cards()[1]);
    expect(owed()).toBe(1);
  });
  it('nor does a page that takes longer over the first press than the thumb over its second', () => {
    const { takeRune } = S(), clock = performance.now.bind(performance);
    let late = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock() + late);
    useGameStore.setState({ takeRune: (r) => { late += 700; takeRune!(r); } });
    cleanup(); render(<PowersPanel onClose={() => {}} />);
    press(cards()[1]); pass(150);
    press(cards()[1]);
    vi.restoreAllMocks();
    expect(owed()).toBe(2);
  });
  it('a press on another card is no second press, however quick', () => {
    press(cards()[0], 200); pass(60);
    press(cards()[2], 600);
    expect(owed()).toBe(1);
  });
  it('the same number typed twice takes one, and another number the next', () => {
    const at = (el: Element) => cards().indexOf(el as HTMLElement);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return { left: 100 + at(this) * 300, top: 100, width: 200, height: 300 } as DOMRect; });
    const type = (n: number) => fireEvent.keyDown(window, { code: `Digit${n}` });
    type(2); pass(150); type(2);
    expect(owed()).toBe(2);
    type(3);
    expect(owed()).toBe(1);
  });
});

it('a double tap that opened the runes takes none of them', () => {
  useGameStore.setState({ level: 4, runeBook: atLevel(newBook(), 1, 4) });
  const { rerender } = render(<button type="button" data-testid="way-in" {...onTap(() => rerender(<PowersPanel onClose={() => {}} />))} />);
  const box = screen.getByTestId('way-in');
  box.getBoundingClientRect = () => ({ left: 380, top: 280, right: 420, bottom: 320 }) as DOMRect;
  fireEvent.touchEnd(box, { changedTouches: [{ clientX: 400, clientY: 300 }] });
  pass(150);
  press(screen.getAllByTestId(/^choice-/)[1]);
  expect(S().runeBook.owed.length).toBe(3);
});

it('a double click on Equip buys no other crate, where the button for one slides under it', () => {
  useGameStore.setState({ coins: 500, equipment: { ...S().equipment, weapon: null }, questSpine: { index: 9 } as never, crates: { opened: 5, gift: false, rare: 0, legendary: 0, mythic: 0 } });
  render(<CratePanel onClose={() => {}} />);
  press(screen.getByTestId('crate-open')); pass(5000);
  if (screen.queryByTestId('crate-reel')) press(screen.getByTestId('crate-reel'), 400, 100);
  press(screen.getByTestId('crate-equip'), 450);
  pass(150);
  press(screen.getByTestId('crate-open'), 450);
  expect(S().coins).toBe(500 - CRATE_PRICE);
  pass(DOUBLE_MS);
  press(screen.getByTestId('crate-open'), 450);
  expect(S().coins).toBe(500 - 2 * CRATE_PRICE);
});

it('a press on Forge makes the giant, and the anvil comes where the button was: the second of a double press has nothing to spend', () => {
  useGameStore.setState({ inventory: { ...S().inventory, blocks: { ...S().inventory.blocks, Stormcaller: 3 } } });
  render(<ForgePanel onClose={() => {}} />);
  press(screen.getByTestId('forge-giant-Stormcaller'), 100);
  press(screen.getByTestId('forge-giant-buy-Stormcaller')); pass(200); press(screen.getByTestId('giant-anvil'));
  expect(screen.queryByTestId('forge-giant-buy-Stormcaller')).toBeNull();
  expect([S().inventory.blocks['Giant Stormcaller'], S().inventory.blocks.Stormcaller, S().weaponTemper['Giant Stormcaller'] ?? 0]).toEqual([1, 1, 0]);
});

it('lanterns are made as fast as they are asked for', () => {
  useGameStore.setState({ coins: 100, inventory: { ...S().inventory, blocks: { ...S().inventory.blocks, coal: 10, iron: 5, lantern: 0 } } });
  render(<ForgePanel onClose={() => {}} />);
  press(screen.getByTestId('forge-offer-goods:lantern'), 100);
  for (let i = 0; i < 5; i++) { press(screen.getByTestId('forge-buy-goods:lantern')); pass(90); }
  expect(S().inventory.blocks.lantern).toBe(5);
});

it('of two things won together a double press puts on the one that was read, and not the one that comes after it', () => {
  useGameStore.setState({ gameStarted: true, atTitle: false });
  setActive(true);
  render(<><PrizeKeeper /><PrizeCard /></>);
  act(() => useGameStore.setState((s) => ({ inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, 'Diamond Helmet': 1, 'Diamond Boots': 1 } } })));
  const up = () => screen.queryByTestId('prize')?.dataset.prize, worn = () => { const { head, boots } = S().equipment; return [head, boots].filter((x) => x?.startsWith('Diamond')).length; };
  const wear = () => fireEvent.keyDown(window, { code: 'KeyU' });
  for (let i = 0; i < 10 && !up(); i++) pass(100);
  const first = up();
  expect(first, 'SETUP').toMatch(/^Diamond/);
  wear(); pass(300); wear();
  expect(worn()).toBe(1);
  pass(700);
  expect(up()).toMatch(/^Diamond/);
  expect(up()).not.toBe(first);
  wear();
  expect(worn()).toBe(2);
  resetInput();
});
