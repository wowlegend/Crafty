// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, cleanup, act } from '@testing-library/react';
import { useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { blightHeartSite } from '../../src/world/blightHeart';
import { shakeTrauma, _resetShake } from '../../src/game/cameraShakeChannel.js';

const lair = blightHeartSite();
const S = () => useGameStore.getState();
const calls = () => S().addNotification.mock.calls.map(([key, type, o]) => [key, type, o?.boss]);

/** A player of level 9 at the lair, through one of the arrival poll's ticks. */
const arrive = (over = {}) => {
  useGameStore.setState({ playerPosition: { x: lair.x, y: 40, z: lair.z }, hitstopUntil: 0, screenShake: 0, bloomSpikeUntil: 0,
    bossHealth: 700, bossActive: false, bossDefeated: false, getMobGroundLevel: null, addNotification: vi.fn(), ...over });
  _resetShake();
  renderHook(() => useBossSystem(9));
  act(() => { vi.advanceTimersByTime(1600); });
};
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('arriving at the lair wakes the dragon', () => {
  it('its call, its roar from over the lair and deeper than in any of its moves, a freeze, a flash and a black sky', () => {
    const roar = vi.fn();
    arrive({ playSpatialSound: roar });
    expect(calls()).toEqual([['notice.bossAwakens', 'danger', true]]);
    const [name, from, rate] = roar.mock.calls[0];
    expect([name, from[0], from[2]]).toEqual(['roar', lair.x, lair.z]);
    expect(rate).toBeLessThan(0.8);
    expect(S().hitstopUntil).toBeGreaterThan(0);
    expect(S().bloomSpikeUntil).toBeGreaterThan(0);
    expect(S().dangerLevel).toBe(2);
  });

  it('the camera shakes less than at a hit, and nothing turns red as if the player were hurt', () => {
    arrive();
    const shake = shakeTrauma();
    expect(shake).toBeGreaterThan(0);
    expect(S().screenShake).toBeFalsy();
    _resetShake();
    S().triggerCameraShake(1);
    expect(shake).toBeLessThan(shakeTrauma());
  });

  it('not from far away, and not once it is slain', () => {
    for (const over of [{ playerPosition: { x: lair.x + 500, y: 40, z: lair.z + 500 } }, { bossDefeated: true }]) {
      arrive(over);
      expect(calls()).toEqual([]);
      expect(S().hitstopUntil).toBe(0);
      cleanup();
    }
  });
});
