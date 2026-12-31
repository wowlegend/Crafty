// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';

/** The merchant traded with: the purse and the bag after each press of Buy. */
vi.mock('../../src/audio/SoundManager', () => ({
  useGameSounds: () => ({ playPickup: () => {} }),
}));
const { TradingInterface } = await import('../../src/ui/TradingInterface.jsx');

const openMerchant = () => render(createElement(TradingInterface, { villager: { npcName: 'Merchant' }, onClose: () => {} }));

/** The Buy button of the ware `name`. */
const buyButton = (name) => screen.getByTestId(`merchant-buy-${name}`);

const bag = () => useGameStore.getState().inventory?.blocks || {};

describe('the merchant', () => {
  beforeEach(() => { useGameStore.setState({ coins: 30, inventory: { blocks: {} } }); });
  afterEach(cleanup);

  it('a potion bought costs its price and lands in the bag', () => {
    openMerchant();
    expect(buyButton('Health Potion').getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(buyButton('Health Potion'));

    expect(useGameStore.getState().coins, 'the coins were not spent').toBe(18);
    expect(bag()['Health Potion'],
      'the potion is not in the bag').toBe(1);
  });

  it('an unaffordable trade takes NOTHING and delivers NOTHING', () => {
    useGameStore.setState({ coins: 5 });
    openMerchant();
    const btn = buyButton('Health Potion');
    expect(btn.getAttribute('aria-disabled'), 'the merchant offers a trade the player cannot afford as though they could').toBe('true');

    // The button is told apart and marked, but a press still answers: it says how many coins are missing.
    fireEvent.click(btn);
    expect(useGameStore.getState().coins, 'coins were taken for a trade that could not complete').toBe(5);
    expect(bag()['Health Potion'], 'a potion was handed over for free').toBeUndefined();
  });

  it('spending is capped by the balance across repeated purchases', () => {
    openMerchant();
    const btn = () => buyButton('Health Potion');
    fireEvent.click(btn());
    fireEvent.click(btn());
    expect(useGameStore.getState().coins).toBe(6);
    expect(bag()['Health Potion']).toBe(2);

    expect(btn().getAttribute('aria-disabled'), 'a third potion is offered on a 6-coin balance').toBe('true');
    fireEvent.click(btn());
    expect(useGameStore.getState().coins, 'the balance went negative').toBe(6);
    expect(bag()['Health Potion']).toBe(2);
  });
});
