// How long a blow the player takes holds the world still.
import { describe, it, expect } from 'vitest';
import { hurtStopMs, isNewHit } from './hurtFeel.js';
import { HITSTOP } from './trauma.js';

const MAX = 100;

describe('hurtStopMs — the freeze grades with what the hit cost you', () => {
  it('escalates through the same light/heavy/crit vocabulary as outgoing hits', () => {
    // One vocabulary across both directions: a player learns "long freeze = big hit" once.
    expect(hurtStopMs(5, MAX)).toBe(HITSTOP.light);
    expect(hurtStopMs(15, MAX)).toBe(HITSTOP.heavy);
    expect(hurtStopMs(30, MAX)).toBe(HITSTOP.crit);
  });

  it('grades on a FRACTION of max health, not absolute damage', () => {
    // The same blow should read as devastating at level 1 and survivable at level 20, which is what the
    // numbers mean. A flat threshold would make every late-game hit a light tap.
    expect(hurtStopMs(25, 100)).toBe(HITSTOP.crit);
    expect(hurtStopMs(25, 400)).toBe(HITSTOP.light);
  });

  it('does NOT freeze on a hit that took nothing', () => {
    // Otherwise armour would paradoxically make the screen stutter MORE as it absorbed more, which is the
    // opposite of what the player earned.
    expect(hurtStopMs(0, MAX)).toBe(0);
    expect(hurtStopMs(-5, MAX)).toBe(0);
  });
});

describe('isNewHit — one kick per hit, not one per frame', () => {
  // The camera lives in the per-frame controller, which polls the store rather than subscribing (GLI).
  // Without an edge detector a single hit would kick the camera every frame until the next one.
  it('fires once for a new stamp and not again for the same one', () => {
    const hit = { angle: 1, t: 5000 };
    expect(isNewHit(0, hit)).toBe(true);
    expect(isNewHit(5000, hit)).toBe(false);
  });

  it('fires for an EARLIER stamp too — a reload can move the clock backwards', () => {
    // Deliberately `!==` rather than `>`: after a reset the stamp can be lower, and a `>` comparison would
    // silently stop kicking for the rest of the session.
    expect(isNewHit(9000, { angle: 1, t: 100 })).toBe(true);
  });
});
