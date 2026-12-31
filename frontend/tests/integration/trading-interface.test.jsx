// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { TradingInterface } from '../../src/ui/TradingInterface.jsx';
import { SoundProvider } from '../../src/audio/SoundManager.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// The villager merchant sells consumables for coins, and only that: there is no ore-to-crystal or crystal-to-wand trade
// (DECISIONS 2026-10-28 W1-H item 6). This renders the REAL TradingInterface, clicks the REAL
// Buy and Sell buttons, and asserts the store mutated (spendCoins + addToInventory).
// jsdom has no AudioContext, so useGameSounds' playSound early-returns (guarded) — render-safe.
const ORIGINAL_INV = useGameStore.getState().inventory;
const ORIGINAL_COINS = useGameStore.getState().coins;

beforeEach(() => {
  useGameStore.setState({ coins: 0, inventory: { blocks: {}, tools: {}, magic: {} } });
});
afterEach(() => {
  cleanup();
  useGameStore.setState({ inventory: ORIGINAL_INV, coins: ORIGINAL_COINS });
});

// TradingInterface calls useGameSounds() -> useSounds(), which requires the SoundProvider context.
const renderTrade = () => render(
  <TradingInterface villager={{ npcName: 'Test Merchant' }} onClose={() => {}} />,
  { wrapper: SoundProvider }
);

describe('TradingInterface (jsdom) — real trade buttons mutate the store', () => {
  it('coin trade: Coins -> Health Potion spends 12 coins and grants 1 potion', () => {
    useGameStore.setState({ coins: 20, inventory: { blocks: {}, tools: {}, magic: {} } });
    renderTrade();

    fireEvent.click(screen.getByTestId('merchant-buy-Health Potion'));

    const s = useGameStore.getState();
    expect(s.coins).toBe(8); // 20 - 12
    expect(s.inventory.blocks['Health Potion']).toBe(1);
  });

  it('a potion the player cannot pay for changes nothing and says what is short', () => {
    useGameStore.setState({ coins: 5, inventory: { blocks: {}, tools: {}, magic: {} } });
    renderTrade();

    fireEvent.click(screen.getByTestId('merchant-buy-Health Potion'));

    const s = useGameStore.getState();
    expect(s.coins).toBe(5); // unchanged
    expect(s.inventory.blocks['Health Potion']).toBeUndefined(); // no phantom grant
    expect(screen.getByTestId('trade-message').textContent).toBe('Not enough: 12 coins (have 5)');
  });

  it('offers no crystal or wand trade and shows no crystal or wand count', () => {
    renderTrade();
    expect(screen.getAllByTestId(/^merchant-buy-/).map((b) => b.dataset.testid), 'the merchant offers other than its two potions').toEqual(['merchant-buy-Health Potion', 'merchant-buy-Mana Potion']);
    expect(screen.queryByText(/crystal/i)).toBeNull();
    expect(screen.queryByText(/wand/i)).toBeNull();
  });

  it('the merchant buys a drop the player holds: one leaves the bag and its price is paid', () => {
    useGameStore.setState({ coins: 2, inventory: { blocks: { Emerald: 2, stone: 4 }, tools: {}, magic: {} } });
    renderTrade();
    expect(screen.queryByTestId('merchant-sell-stone'), 'the merchant offers to buy a mined block').toBeNull();
    fireEvent.click(screen.getByTestId('merchant-sell-buy-Emerald'));
    const s = useGameStore.getState();
    expect(s.inventory.blocks.Emerald).toBe(1);
    expect(s.coins).toBe(2 + 15);
    expect(screen.getByText('Sold 1 Emerald for 15 coins')).toBeTruthy();
  });

  it('Sell all sells the whole stack at its price, and no more', () => {
    useGameStore.setState({ coins: 0, inventory: { blocks: { Leather: 5 }, tools: {}, magic: {} } });
    renderTrade();
    fireEvent.click(screen.getByTestId('merchant-sell-all-Leather'));
    const s = useGameStore.getState();
    expect([s.inventory.blocks.Leather, s.coins]).toEqual([0, 10]);
  });

  it('a second press on Sell sells no other weapon, and a legendary or a giant is asked about first', () => {
    useGameStore.setState({ coins: 0, inventory: { blocks: { 'Militia Sword': 1, 'Hunting Spear': 1, 'Giant Militia Sword': 1 }, tools: {}, magic: {} } });
    vi.useFakeTimers();
    renderTrade();
    const have = (name) => useGameStore.getState().inventory.blocks[name];
    // Pressed where the pointer stands: at the right end of whatever weapon is the first of the list now.
    const press = () => fireEvent.click([...document.querySelector('[data-testid^="merchant-spare-"]').querySelectorAll('button')].at(-1), { clientX: 900, clientY: 200 });
    const later = () => act(() => { vi.advanceTimersByTime(500); });
    press(); press();
    expect(have('Giant Militia Sword'), 'a double press sold the giant').toBe(1);
    later();
    fireEvent.click(screen.getByTestId('merchant-spare-yes'));
    expect(have('Giant Militia Sword')).toBe(0);
    later();
    press(); press();
    expect([have('Hunting Spear'), have('Militia Sword')].sort(), 'a double press on a plain weapon sold two').toEqual([0, 1]);
    vi.useRealTimers();
  });

  it('with no drop to sell, the merchant says what they buy', () => {
    renderTrade();
    expect(within(screen.getByTestId('merchant-sell')).queryAllByRole('button')).toEqual([]);
    expect(screen.getByTestId('merchant-sell').textContent).toContain('the merchant will buy them');
  });
});
