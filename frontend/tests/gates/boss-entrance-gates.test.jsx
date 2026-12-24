// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, cleanup, act } from '@testing-library/react';
import { useBossSystem, bossCall } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore';
import { blightHeartSite } from '../../src/world/blightHeart';
import { ENTRANCE } from '../../src/dragon/entrance.ts';
import { tIn } from '../../src/i18n/i18n.js';
import { notificationText, toNotification } from '../../src/ui/notifications.js';
import { STRINGS } from '../../src/i18n/strings.js';

// The dragon's calls go to the notification channel: what the hook sent, as the toast stack shows it in English.
const notices = () => (useGameStore.getState().addNotification?.mock?.calls ?? [])
  .map(([key, , o]) => notificationText({ key, vars: o?.vars }, (k, v) => tIn('en', k, v)));
import { shakeTrauma, _resetShake } from '../../src/game/cameraShakeChannel.js';

// E-ter/E4 — the dragon's ARRIVAL is the climax of the run and fired a text notification and nothing else,
// while the KILL fires eight isolated effects including hitstop and a bloom spike.
//
// Drives the REAL hook to the REAL spawn condition (level 5 + standing at the lair) and reads the store,
// because the pure beat passing proves only that a list is well-formed, not that the spawn path runs it.

const lair = blightHeartSite();
const atLair = { x: lair.x, y: 40, z: lair.z };

const arm = (over = {}) => {
  useGameStore.setState({
    playerPosition: atLair, gameWon: false,
    hitstopUntil: 0, screenShake: 0, bloomSpikeUntil: 0,
    bossHealth: 700, bossActive: false, bossDefeated: false,
    getMobGroundLevel: null, addNotification: vi.fn(),
    ...over,
  });
};

/** Mount at level 9 and let the 1500ms arrival poll fire once. */
const spawn = () => {
  const r = renderHook(() => useBossSystem(9));
  act(() => { vi.advanceTimersByTime(1600); });
  return r;
};

describe('E4 — arriving at the lair lands a beat, not just a toast', () => {
  beforeEach(() => { vi.useFakeTimers(); arm(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('still announces the dragon — the message is the load-bearing effect', () => {
    spawn();
    expect(notices()).toEqual([expect.stringMatching(/Shadow Dragon awakens/)]);
  });

  it('the arrival is one of the dragon\'s calls, marked `boss`, so the encounter column shows it in the boss bar\'s line', () => {
    spawn();
    const calls = useGameStore.getState().addNotification.mock.calls.map(([key, type, o]) => [key, type, o?.boss]);
    expect(calls).toEqual([['notice.bossAwakens', 'danger', true]]);
  });

  it('a call through bossCall is a one-off call, marked `boss`, and a dictionary key, not a sentence', () => {
    useGameStore.getState().addNotification.mockClear();
    bossCall('notice.bossPhase2', 'danger');
    const [[k, ty, o]] = useGameStore.getState().addNotification.mock.calls;
    const n = toNotification(k, ty, o);
    expect([n.key, n.type, !!n.boss]).toEqual(['notice.bossPhase2', 'danger', true]);
    expect(STRINGS.en[k], `${k} is not in the dictionary, so its toast would show the key`).toEqual(expect.any(String));
  });

  it('ROARS from over its lair, deeper than in any of its moves', () => {
    const played = vi.fn();
    useGameStore.setState({ playSpatialSound: played });
    spawn();
    useGameStore.setState({ playSpatialSound: null });
    const [name, from, rate] = played.mock.calls[0];
    expect(name).toBe('roar');
    expect(from[0]).toBe(lair.x);
    expect(rate).toBeLessThan(0.8);
  });

  it('FREEZES on arrival — the entrance had no hitstop at all', () => {
    const before = useGameStore.getState().hitstopUntil;
    spawn();
    expect(useGameStore.getState().hitstopUntil).toBeGreaterThan(before);
  });

  it('SHAKES THE CAMERA — not the damage vignette, which is what it used to do', () => {
    // screenShake drives DamageOverlay's intensity, i.e. the RED DAMAGE VIGNETTE. The arrival used to
    // paint the take-damage cue over the climax, so the player read "I am being hurt" at the moment the
    // beat exists to make them stop. This gate asserted the wrong thing and stayed green through it.
    _resetShake();
    spawn();
    expect(shakeTrauma(), 'the arrival no longer shakes the camera at all').toBeGreaterThan(0);
    expect(useGameStore.getState().screenShake, 'the arrival is painting the damage vignette again').toBeFalsy();
  });

  it('shakes LESS than being hit — the beat is dread, not an impact', () => {
    // The design doc asks for "felt, but below a damage hit". A normal melee hit is weight 1.0.
    _resetShake();
    spawn();
    const arrival = shakeTrauma();
    _resetShake();
    useGameStore.getState().triggerCameraShake(1.0);
    expect(arrival, 'the arrival hits harder than taking a hit').toBeLessThan(shakeTrauma());
  });

  it('SPIKES the bloom as the lair wakes', () => {
    const before = useGameStore.getState().bloomSpikeUntil;
    spawn();
    vi.advanceTimersByTime(500); // the cases before it lit the picture up a moment ago: it waits its turn (game/flashes.ts)
    expect(useGameStore.getState().bloomSpikeUntil).toBeGreaterThan(before);
  });

  it('snaps the danger mood — this part ALREADY worked and must not regress', () => {
    // The registry listed "no mood snap" among the gaps; bossSystem's A5 bridge has driven dangerLevel off
    // bossActive all along. Asserted so the correction stays true rather than being re-broken.
    spawn();
    expect(useGameStore.getState().dangerLevel).toBe(2);
  });

  it('the shake decays on its own, with no timeout to forget', () => {
    // There used to be a setTimeout clearing screenShake after 900ms. Trauma decays itself, frame-rate
    // independently, so the clear cannot be missed, double-fired, or leak past an unmount.
    _resetShake();
    spawn();
    expect(shakeTrauma()).toBeGreaterThan(0);
    for (let i = 0; i < 90; i++) useGameStore.getState().decayCameraShake(1 / 60);
    expect(shakeTrauma(), 'the arrival shake never settles').toBe(0);
  });
});

describe('E4 — the beat is suppressed where it would do harm', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('does not fire at all while the player is far from the lair', () => {
    arm({ playerPosition: { x: lair.x + 500, y: 40, z: lair.z + 500 } });
    spawn();
    expect(notices()).toEqual([]);
    expect(useGameStore.getState().hitstopUntil).toBe(0);
  });

  it('does not fire once the dragon is slain', () => {
    arm({ bossDefeated: true });
    spawn();
    expect(useGameStore.getState().hitstopUntil).toBe(0);
  });
});
