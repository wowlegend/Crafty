// @vitest-environment jsdom
//
// A STAGED CAST IS ENDED ON THE SPELL SYSTEM'S SIDE. The lookbook's unstage() (render/lookbookSeam.js) calls the store's
// endDeterministicCast before it lets the world go: a projectile left flying would strike the next mobs staged in front
// of the eye. The seam's own gates stub that call, so this proves its other end: the real EnhancedMagicSystem mounted,
// a deterministic cast spawned through the store, ended through the store, and what the system renders read before and
// after (each draw component stands in as a marker element of its kind).
//
// Mutation-Proof: see the commit trailer.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, waitFor } from '@testing-library/react';

vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig()), useFrame: () => {} }));
vi.mock('../../src/render/spellVfx', () => ({
  EnhancedSpellProjectile: () => <i data-k="projectile" />,
  SpellImpactPop: () => <i data-k="impact" />,
  CastTelegraph: () => <i data-k="telegraph" />,
  ChainArc: () => <i data-k="arc" />,
  MagicWand: () => null,
  ImpactPools: () => null,
  spawnImpact() {},
  impactPoolsLive: () => null,
  advanceImpactPools() {},
  STAGED_IMPACT_AGE_MS: 0,
}));
vi.mock('../../src/SoundManager', () => ({
  useGameSounds: () => ({ playMagicCast() {}, playMagicHit() {}, playMagicExplosion() {} }),
}));

const { EnhancedMagicSystem } = await import('../../src/EnhancedMagicSystem.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { callTestHook, _resetBridge } = await import('../../src/devtest/testBridge.js');

const drawn = (k) => document.querySelectorAll(`[data-k="${k}"]`).length;

beforeEach(() => {
  _resetBridge();
  useGameStore.setState({
    isAlive: true, addNotification: () => {}, playSpatialSound: () => {}, triggerGPUSparks: () => {}, triggerBloomSpike: () => {},
  });
  render(<EnhancedMagicSystem />);
});
afterEach(() => cleanup());

describe('endDeterministicCast', () => {
  it('leaves no projectile, telegraph, impact or arc of a staged cast', async () => {
    const st = useGameStore.getState();
    expect(typeof st.spawnDeterministicCast, 'EnhancedMagicSystem registered no staged cast').toBe('function');
    act(() => { useGameStore.getState().spawnDeterministicCast({ spellType: 'fireball' }); });
    // Presence first: the cast draws each part this gate then sees gone, once the lazy effects module has loaded.
    expect(callTestHook('readProjectiles').length, 'SETUP: the staged cast made no projectile').toBe(1);
    await waitFor(() => expect(drawn('projectile')).toBeGreaterThan(0)).catch(() => {});
    expect([drawn('projectile'), drawn('telegraph'), drawn('impact')].every((n) => n > 0),
      `SETUP: the staged cast drew [projectile, telegraph, impact] ${[drawn('projectile'), drawn('telegraph'), drawn('impact')]}`).toBe(true);
    act(() => { useGameStore.getState().endDeterministicCast(); });
    expect(callTestHook('readProjectiles'), 'a projectile is still flying').toEqual([]);
    expect({ projectile: drawn('projectile'), telegraph: drawn('telegraph'), impact: drawn('impact'), arc: drawn('arc') })
      .toEqual({ projectile: 0, telegraph: 0, impact: 0, arc: 0 });
  });
});
