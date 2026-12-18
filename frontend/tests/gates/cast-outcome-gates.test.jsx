// @vitest-environment jsdom
//
// WHETHER A CAST WENT OUT, AND WHAT IT CARRIED. Components applies an armed imbue to a cast only when castSpell
// reports the projectile went out: a cast refused for mana takes no ember, keeps the stance armed and withdraws the
// element it parked (triggerSpellCast). That makes castSpell's return value and the projectile's imbueKind the two
// facts the call site and tests/e2e/ember.spec.js read, so this proves the producer of each: the real
// EnhancedMagicSystem mounted, the store's real castSpell called, the projectile read through the real test hook.
//
// WHAT THIS DOES NOT CHECK: the call site's use of either (tests/e2e/ember.spec.js drives F with an armed imbue, with and
// without the mana for it), or the impact that turns imbueKind into a zone.
//
// Mutation-Proof: see the commit trailer.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig()), useFrame: () => {} }));
vi.mock('../../src/render/spellVfx', () => ({
  EnhancedSpellProjectile: () => null,
  SpellImpactPop: () => null,
  CastTelegraph: () => null,
  ChainArc: () => null,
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
const { armImbueCast, consumeImbueCast } = await import('../../src/game/elemancerChannel.js');

const live = () => callTestHook('readProjectiles');
const cast = (type = 'fireball') => {
  const before = new Set(live().map((p) => p.id));
  let out;
  act(() => { out = useGameStore.getState().castSpell(type); });
  return { out, made: live().filter((p) => !before.has(p.id)) };
};

beforeEach(() => {
  _resetBridge();
  consumeImbueCast();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 40, 0);
  cam.lookAt(0, 40, -1);
  cam.updateMatrixWorld(true);
  useGameStore.setState({
    isAlive: true, mana: 1e6, maxMana: 1e6, gameCamera: cam, addNotification: () => {},
    playSpatialSound: () => {}, triggerGPUSparks: () => {}, triggerBloomSpike: () => {},
  });
  render(<EnhancedMagicSystem />);
  expect(typeof useGameStore.getState().castSpell, 'EnhancedMagicSystem registered no castSpell').toBe('function');
});
afterEach(() => {
  cleanup();
  consumeImbueCast();
});

describe('castSpell says whether the projectile went out', () => {
  it('a cast with the mana for it returns true and makes one projectile', () => {
    const { out, made } = cast();
    expect(made.length, 'the cast made no projectile, so nothing below is about one').toBe(1);
    expect(out, 'a cast that went out did not say so').toBe(true);
  });

  it('a cast refused for mana returns a non-true value and makes none, after a cast that did (the same instrument)', () => {
    expect(cast().made.length, 'SETUP: a funded cast made no projectile').toBe(1);
    useGameStore.setState({ mana: 0 });
    const { out, made } = cast();
    expect(made, 'a cast with no mana made a projectile').toEqual([]);
    expect(out, 'a refused cast said it went out').not.toBe(true);
  });

  it('a cast with no player alive returns a non-true value', () => {
    useGameStore.setState({ isAlive: false });
    expect(cast().out).not.toBe(true);
  });

  it('a name that is not a spell (a corrupt save\'s constructor) casts nothing, spends nothing and says nothing', () => {
    const notes = [];
    let t = 1e9;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 5000)); // each call is past the denial throttle
    try {
      useGameStore.setState({ mana: 0, addNotification: (text) => notes.push(text) });
      cast();
      expect(notes.length, 'SETUP: a cast refused for mana raised no notice, so this instrument sees none').toBe(1);
      notes.length = 0;
      useGameStore.setState({ mana: 50 });
      for (const name of ['constructor', 'toString', 'hasOwnProperty']) {
        const { out, made } = cast(name);
        expect(made, name).toEqual([]);
        expect(out, name).not.toBe(true);
      }
      expect(useGameStore.getState().mana, 'a name that is not a spell spent mana').toBe(50);
      expect(notes, 'a name that is not a spell was refused as if for mana').toEqual([]);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('the projectile reports the element it carries', () => {
  it('a parked kind rides the next cast, and only that one', () => {
    armImbueCast('frozen');
    expect(cast().made.map((p) => p.imbueKind), 'the parked kind did not ride the cast').toEqual(['frozen']);
    expect(cast().made.map((p) => p.imbueKind), 'a plain cast carried an element').toEqual([null]);
  });
});

describe('a cast is counted only when it went out', () => {
  it('the Stats panel\'s count rises for a funded cast and not for one refused for mana or life', () => {
    let counted = 0;
    useGameStore.setState({ onSpellCast: () => { counted += 1; } });
    expect(cast().made.length, 'SETUP: a funded cast made no projectile').toBe(1);
    expect(counted, 'a cast that went out was not counted').toBe(1);
    useGameStore.setState({ mana: 0 });
    cast();
    expect(counted, 'a cast refused for mana was counted').toBe(1);
    useGameStore.setState({ mana: 1e6, isAlive: false });
    cast();
    expect(counted, 'a cast with no player alive was counted').toBe(1);
  });
});
