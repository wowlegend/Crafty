import { describe, it, expect } from 'vitest';
import { ENERGY_PROFILE } from './spellVisualProfiles';

describe('W2-T4 per-element silhouette is the hero + distinct trail/impact', () => {
  const els = ['fireball', 'iceball', 'lightning', 'arcane'];
  it('the four silhouettes are DISTINCT (no shared shape)', () => {
    const shapes = els.map((e) => ENERGY_PROFILE[e].shape);
    expect(new Set(shapes).size).toBe(4);
  });
  it('the four TRAILS are distinct', () => {
    expect(new Set(els.map((e) => ENERGY_PROFILE[e].trail)).size).toBe(4);
  });
  it('the four IMPACTS are distinct', () => {
    expect(new Set(els.map((e) => ENERGY_PROFILE[e].impact)).size).toBe(4);
  });
  it('the shape reads first (its emissive boosted; the white core sphere is gone, W3-A PR A)', () => {
    for (const e of els) {
      expect(ENERGY_PROFILE[e].glowIntensity).toBeGreaterThanOrEqual(5.0); // shape reads first
    }
  });
});
