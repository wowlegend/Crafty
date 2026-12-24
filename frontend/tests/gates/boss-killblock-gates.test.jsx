// @vitest-environment jsdom
import { woundDragon } from '../_support/woundDragon.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bossHide } from '../../src/game/bossCombat.js';
import { renderHook, act } from '@testing-library/react';
import { applyBossDamage, runBossKillEffects } from '../../src/dragon/kill.ts';
import { useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';
import { BOSS_CONFIG } from '../../src/game/bossConfig';
import { callTestHook } from '../../src/devtest/testBridge';

/** What a beginner's blow is divided by. */
const BOSS_HIDE = bossHide(1);

// B2h — THE BOSS KILL RAN INSIDE A setState UPDATER; ONE THROW VOIDED THE WIN IRRECOVERABLY.
// (18-domain review, HIGH.)
//
// The whole kill (~8 side effects) ran inside `setBossHealth(prev => {...})` with the idempotency latch set
// FIRST and the win latch (markGameWon) LAST. If a reward threw (grantXP, loot), every effect after it —
// including the win — silently didn't run, while the idempotency latch was already set, so a retry
// short-circuited. Result: bossHealth 0, bossDefeated true, gameWon FALSE forever. The game's win, voided.
//
// FIX: `applyBossDamage` is the pure updater (health only); the effects moved to a post-commit runner that
// runs each in ISOLATION with the win latch LAST, so a throwing reward can't strand the win.
//
// MUTATION-PROOF: in dragon/kill.ts drop the isolation (`const isolate = (name, fn) => fn?.();`) — the
// "a throwing reward does not void the win" gate goes RED.

describe('B2h applyBossDamage — the pure updater', () => {
  it('subtracts and clamps, and reports the kill', () => {
    expect(applyBossDamage(700, 100)).toEqual({ newHealth: 600, killed: false });
    expect(applyBossDamage(50, 100)).toEqual({ newHealth: 0, killed: true });
    expect(applyBossDamage(100, 100)).toEqual({ newHealth: 0, killed: true });
  });
});

describe('B2h runBossKillEffects — isolation with the win last', () => {
  it('a throwing effect does not stop the effects after it (the win still runs)', () => {
    const order = [];
    const failed = runBossKillEffects([
      ['reward', () => { throw new Error('boom'); }],
      ['loot', () => order.push('loot')],
      ['win', () => order.push('win')],
    ]);
    expect(order).toEqual(['loot', 'win']);      // both ran despite 'reward' throwing
    expect(failed.map((f) => f.name)).toEqual(['reward']);
  });
});

// End-to-end through the REAL hook: force-spawn the boss (DEV hook), damage it to 0, and assert the win
// fires — even when a reward throws. Proves the effects are wired AND isolated.
const spawnBoss = () => {
  act(() => callTestHook('spawnDragonAt', [0, 50, 0]));
  expect(useGameStore.getState().bossActive, 'SETUP: the dragon is not awake').toBe(true);
};

describe('B2h wiring — the kill survives a throwing reward', () => {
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
    expect(grantXP).toHaveBeenCalledWith(BOSS_CONFIG.xpReward, 'Shadow Dragon Defeated!');
    expect(useGameStore.getState().hitstopUntil).toBeGreaterThan(0);
  });

  it('THE BUG: a reward that THROWS must not void the kill', () => {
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
