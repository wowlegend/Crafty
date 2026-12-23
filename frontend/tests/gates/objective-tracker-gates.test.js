import { describe, it, expect } from 'vitest';
import { bearingDeg } from '../../src/game/compass.js';

describe('bearingDeg — full-circle bearing -> arrow rotation (pure)', () => {
  it('maps pct (50=ahead) to degrees [-180,180]', () => {
    expect(bearingDeg(50)).toBe(0);     // dead ahead
    expect(bearingDeg(0)).toBe(-180);   // directly behind (left edge)
    expect(bearingDeg(100)).toBe(180);  // directly behind (right edge)
    expect(bearingDeg(75)).toBe(90);    // 90deg to the right
    expect(bearingDeg(25)).toBe(-90);   // 90deg to the left
  });
});
