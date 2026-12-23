import { describe, it, expect } from 'vitest';
import { blightHeartSite, BLIGHT_RADIUS } from './blightHeart.ts';

describe('blightHeart site + chunk', () => {
  it('the site sits at >= BLIGHT_RADIUS on the NE diagonal', () => {
    const { x, z } = blightHeartSite();
    expect(x).toBe(z);
    expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(BLIGHT_RADIUS);
  });
});
