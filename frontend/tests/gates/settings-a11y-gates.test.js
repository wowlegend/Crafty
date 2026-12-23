import { describe, it, expect } from 'vitest';
import { motionIntensity } from '../../src/game/a11y.ts';

// S2: prefers-reduced-motion is auto-respected (drives the dial to 0) + an explicit Settings toggle.
describe('settings a11y gates (M3 #3 S2 -- reduced motion)', () => {

  it('motionIntensity maps reduced-motion -> 0, else the user scale', () => {
    expect(motionIntensity(true, 1)).toBe(0);
    expect(motionIntensity(false, 0.5)).toBe(0.5);
  });

});

