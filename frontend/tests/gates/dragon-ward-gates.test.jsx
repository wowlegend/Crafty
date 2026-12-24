// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bossCombat, bossHide } from '../../src/game/bossCombat.js';
import { render, renderHook, screen, cleanup, act } from '@testing-library/react';
import { shrineWard, SHRINE_WARD_MAX } from '../../src/game/frontier.js';
import { bossTierStats, wardedDamage, WARD_STRIPS } from '../../src/game/bossTier.js';
import { dragonCtx, CORE_MOVES } from '../../src/game/dragonMoves.js';
import { useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';
import { blightHeartSite } from '../../src/world/blightHeart';
import { whenLoaded } from '../_support/whenLoaded.js';
import { Fight } from '../../src/ui/HUD.jsx';

/** What a beginner's blow is divided by. */
const BOSS_HIDE = bossHide(1);

/**
 * THE DRAGON ANSWERS THE LIGHT (W3-B relight, R4). Each lit shrine, up to three, weakens the Shadow Dragon: the player's
 * hits land as if it had 10% less health per shrine (game/bossTier.js wardedDamage), and it loses a trick in order:
 * the skeletons it calls, then the lava, then the fireball (WARD_STRIPS). The bar says why ("Weakened by N lit shrines").
 * The ward is on the hits and not on the max health, so every saved health, phase threshold and bar stays the tier's.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, each observed RED, an identity mutant SURVIVED; receipts in the commit.
 *
 * NOT CHECKED HERE: the dragon choosing its moves in a running game (tests/e2e/dragon-*.spec.js drive the machine with
 * the tricks the ctx hands it; the ctx is checked here).
 */

const lair = blightHeartSite();
const AT_LAIR = { x: lair.x, y: 40, z: lair.z };
const MAX0 = bossTierStats(0).health;
const KEYS = ['1_2', '3_4', '5_6', '7_8', '9_10'];

describe('the ward\'s arithmetic', () => {
  it('counts lit shrines up to three, and anything not a count is no ward', () => {
    expect([0, 1, 2, 3, 4, 9, NaN, -1, undefined, '2'].map(shrineWard)).toEqual([0, 1, 2, 3, 3, 3, 0, 0, 0, 0]);
    expect(SHRINE_WARD_MAX).toBe(3);
  });
  it('takes the skeletons first, then the lava, then the fireball, and never a core move', () => {
    const tricks = (n) => bossTierStats(0, { shrinesLit: n }).tricks.slice().sort();
    expect(tricks(0)).toEqual(['fireball', 'lava', 'summon']);
    expect(tricks(1)).toEqual(['fireball', 'lava']);
    expect(tricks(2)).toEqual(['fireball']);
    expect(tricks(3)).toEqual([]);
    expect(tricks(7)).toEqual([]);
    expect(WARD_STRIPS).toEqual(['summon', 'lava', 'fireball']);
    for (const n of [0, 3]) for (const m of CORE_MOVES) expect(bossTierStats(2, { shrinesLit: n }).tricks).not.toContain(m);
  });
  it('a positional index is not a ward: bossTierStats(tier, i) keeps every trick', () => {
    expect(bossTierStats(0, 2).tricks).toContain('summon');
    expect([0, 1, 2].map(bossTierStats).every((s) => s.tricks.includes('summon'))).toBe(true);
  });
  it('a hit lands as on a dragon with 10% less health per shrine: 100 is 100, 111.1, 125, 142.9, 142.9', () => {
    const at = (n) => Math.round(wardedDamage(100, n) * 10) / 10;
    expect([0, 1, 2, 3, 6].map(at)).toEqual([100, 111.1, 125, 142.9, 142.9]);
    expect(wardedDamage(100, NaN)).toBe(100);
  });
});

describe('the move machine reads the ward', () => {
  it('its ctx hands the tricks the lit shrines left, one frozen list per tier and ward', () => {
    const a = dragonCtx({ bossTier: 0, shrinesLit: 1 }, {}).tricks;
    expect([...a].sort()).toEqual(['fireball', 'lava']);
    expect(Object.isFrozen(a)).toBe(true);
    expect(dragonCtx({ bossTier: 0, shrinesLit: 1 }, {}).tricks, 'one list per tier and ward').toBe(a);
    expect(dragonCtx({ bossTier: 0, shrinesLit: 5 }, {}).tricks).toEqual([]);
    expect([...dragonCtx({ bossTier: 0 }, {}).tricks].sort(), 'no ward given is no ward').toEqual(['fireball', 'lava', 'summon']);
    // A return's learned moves are not the ward's to take.
    expect([...dragonCtx({ bossTier: 2, shrinesLit: 3 }, {}).tricks].sort()).toEqual(['diveBomb']);
  });
});

describe('the fight under the ward', () => {
  let grantXP;
  beforeEach(() => {
    vi.useFakeTimers();
    useGameStore.setState(useGameStore.getInitialState(), true);
    useGameStore.setState({ addNotification: vi.fn(), playerPosition: AT_LAIR, getMobGroundLevel: null, nightCount: 5 });
    grantXP = GameMethods.grantXP;
    GameMethods.grantXP = vi.fn();
    bossCombat.took = 0; // no plate of it is half through from the case before
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); GameMethods.grantXP = grantXP; });

  const wake = () => {
    const hook = renderHook(() => useBossSystem(9));
    act(() => { vi.advanceTimersByTime(3200); });
    expect(hook.result.current.bossActive, 'SETUP: the arrival poll did not wake the fight').toBe(true);
    return hook;
  };

  it('with two shrines lit, a 40 hit takes 50, the max stays the tier\'s, and the hook reports the ward', () => {
    useGameStore.setState({ litShrines: KEYS.slice(0, 2) });
    const hook = wake();
    act(() => useGameStore.getState().damageBoss(40 * BOSS_HIDE, 'ally'));
    expect(useGameStore.getState().bossHealth).toBe(MAX0 - 50);
    expect(hook.result.current.bossMaxHealth).toBe(MAX0);
    expect(hook.result.current.shrinesLit).toBe(2);
  });
  it('with none lit, a 40 hit takes 40 and the ward is 0; five lit ward as three', () => {
    const hook = wake();
    act(() => useGameStore.getState().damageBoss(40 * BOSS_HIDE, 'ally'));
    expect(useGameStore.getState().bossHealth).toBe(MAX0 - 40);
    expect(hook.result.current.shrinesLit).toBe(0);
    act(() => useGameStore.setState({ litShrines: KEYS }));
    expect(hook.result.current.shrinesLit).toBe(3);
  });
});

describe('the bar says why', () => {
  afterEach(cleanup);
  const boss = (shrinesLit) => ({ bossActive: true, bossMaxHealth: 700, bossPhase: 0, bossTier: 0, shrinesLit });
  it('a ward of 2 reads "Weakened by 2 lit shrines" on the bar the HUD mounts; a ward of 1 is singular', async () => {
    const { rerender } = render(<Fight bossSystem={boss(2)} />);
    expect((await whenLoaded(() => screen.queryByTestId('boss-ward')))?.textContent).toBe('Weakened by 2 lit shrines');
    rerender(<Fight bossSystem={boss(1)} />);
    expect(screen.getByTestId('boss-ward').textContent).toBe('Weakened by 1 lit shrine');
  });
  it('no ward, no line', async () => {
    render(<Fight bossSystem={boss(0)} />);
    expect(await whenLoaded(() => screen.queryByTestId('boss-health-bar')), 'SETUP: no bar').toBeTruthy();
    expect(screen.queryByTestId('boss-ward')).toBeNull();
  });
});
