// @vitest-environment jsdom
import { woundDragon } from '../_support/woundDragon.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bossHide } from '../../src/game/bossCombat.js';
import { renderHook, act } from '@testing-library/react';
import { useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';
import { BOSS_CONFIG } from '../../src/game/bossConfig';
import { callTestHook } from '../../src/devtest/testBridge';

/** What a beginner's blow is divided by. */
const BOSS_HIDE = bossHide(1);

// A reward that throws costs the player nothing else of the kill. The real hook: a dragon is woken and its health taken to 0.
const spawnBoss = () => {
  act(() => callTestHook('spawnDragonAt', [0, 50, 0]));
  expect(useGameStore.getState().bossActive, 'SETUP: the dragon is not awake').toBe(true);
};

describe('the kill survives a throwing reward', () => {
  let originalGrantXP;
  beforeEach(() => {
    originalGrantXP = GameMethods.grantXP;
    useGameStore.setState({ gameWon: false, bossTier: 0, bossDefeated: false });
  });
  afterEach(() => { GameMethods.grantXP = originalGrantXP; });

  it('killing the boss counts, and grants XP and the hitstop beat', () => {
    const grantXP = vi.fn();
    GameMethods.grantXP = grantXP;
    const { rerender } = renderHook(({ lvl }) => useBossSystem(lvl), { initialProps: { lvl: 10 } });
    spawnBoss();
    rerender({ lvl: 10 });

    act(() => woundDragon(useGameStore.getState().damageBoss, BOSS_CONFIG.health + 100)); // to 0
    rerender({ lvl: 10 });

    expect(useGameStore.getState().bossTier).toBe(1);
    expect(grantXP).toHaveBeenCalledWith(BOSS_CONFIG.xpReward);
    expect(useGameStore.getState().hitstopUntil).toBeGreaterThan(0);
  });

  it('a reward that throws must not void the kill', () => {
    GameMethods.grantXP = () => { throw new Error('reward blew up'); };
    const { rerender } = renderHook(({ lvl }) => useBossSystem(lvl), { initialProps: { lvl: 10 } });
    spawnBoss();
    rerender({ lvl: 10 });

    act(() => woundDragon(useGameStore.getState().damageBoss, BOSS_CONFIG.health + 100));
    rerender({ lvl: 10 });

    // Each effect is isolated, so the kill still counts.
    expect(useGameStore.getState().bossTier).toBe(1);
  });
});
