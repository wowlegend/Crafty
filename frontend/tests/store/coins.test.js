// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// M3b-T1: currency (coins). The store holds a single `coins` wallet (distinct from
// the `gold:8` block mining-XP value). addCoins(n) mutates it and CLAMPS at >= 0 so
// a reward never drives a negative balance and a (future) spend can't underflow.

describe('store coins wallet (addCoins)', () => {
  beforeEach(() => useGameStore.setState({ coins: 0 }));

  it('defaults to 0', () => {
    expect(useGameStore.getState().coins).toBe(0);
  });

  it('addCoins adds a positive amount', () => {
    useGameStore.getState().addCoins(25);
    expect(useGameStore.getState().coins).toBe(25);
    useGameStore.getState().addCoins(10);
    expect(useGameStore.getState().coins).toBe(35);
  });

  it('clamps the wallet at >= 0 (a negative amount can never drive it below zero)', () => {
    useGameStore.getState().addCoins(5);
    useGameStore.getState().addCoins(-100);
    expect(useGameStore.getState().coins).toBe(0);
  });

  it('tolerates a nullish/NaN amount as a no-op (does not corrupt the wallet)', () => {
    useGameStore.getState().addCoins(20);
    useGameStore.getState().addCoins(undefined);
    useGameStore.getState().addCoins(NaN);
    expect(useGameStore.getState().coins).toBe(20);
  });
});
