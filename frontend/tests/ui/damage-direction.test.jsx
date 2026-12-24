// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, screen } from '@testing-library/react';
import { MotionProvider } from '../../src/ui/MotionProvider.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import DamageDirection, { DamageFlash } from '../../src/ui/DamageDirection.jsx';
import { mayLight } from '../../src/game/flashes.ts';

// The edge glow points at what hit the player. A hit with no attacker position (a projectile, a fireball's splash,
// lava) has no direction: the glow must show nothing, not point straight ahead at angle 0 nor at the last attacker.
// Through the real store's damagePlayer, so the gate reads what the game writes, not a hand-set lastHitDir.
const glow = () => document.querySelector('div[style*="z-index: 38"]');

describe('the damage-direction glow', () => {
  let initial;
  beforeEach(() => {
    initial = useGameStore.getState();
    // Alive, past the spawn grace, no lockouts, at the origin facing north.
    useGameStore.setState({ isAlive: true, _spawnTime: 0, damageLockouts: {}, lastHitDir: null, playerPosition: [0, 50, 0] });
  });
  afterEach(() => {
    cleanup();
    useGameStore.setState(initial, true);
  });

  it('points at a sourced hit, and shows nothing after a hit with no attacker position', () => {
    render(<MotionProvider><DamageDirection /></MotionProvider>);
    expect(glow(), 'SETUP: a glow before any hit').toBe(null);
    // Presence first: a hit from the east draws the glow, so the instrument can see one.
    act(() => useGameStore.getState().damagePlayer(5, 'husk', { x: 6, y: 50, z: 0 }, 'husk-1'));
    expect(glow(), 'a sourced hit drew no glow').not.toBe(null);
    act(() => useGameStore.getState().damagePlayer(5, 'lava', null, 'lava'));
    expect(useGameStore.getState().lastHitDir.angle, 'the unsourced hit was not recorded with no direction').toBe(null);
    expect(glow(), 'an unsourced hit drew a glow').toBe(null);
  });

  it('says where every blow came from, though the screen has just lit up as often as it may', () => {
    render(<MotionProvider><DamageDirection /><DamageFlash /></MotionProvider>);
    const now = performance.now();
    act(() => { for (const ago of [900, 500, 100]) mayLight('great', now - ago); });
    act(() => useGameStore.getState().damagePlayer(5, 'husk', { x: 6, y: 50, z: 0 }, 'husk-2'));
    expect(screen.queryByTestId('hit-glow'), 'SETUP: there was room for its light').toBe(null);
    expect(screen.getByTestId('hit-from').style.background).toContain('at 100% 50%');
    expect(screen.queryByTestId('hit-flash')).not.toBe(null);
    act(() => useGameStore.getState().damagePlayer(5, 'husk', { x: -6, y: 50, z: 0 }, 'husk-3'));
    expect(screen.getByTestId('hit-from').style.background).toContain('at 0% 50');
  });
});
