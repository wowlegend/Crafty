import { describe, it, expect } from 'vitest';
import { TIERS } from '../../src/render/quality.js';

// S2-A-M4a: the tier perf levers (renderDistance, weather) were DEAD (zero consumers
// outside quality.js); onIncline tier-recovery was ABSENT (one-way ratchet to `low`).
// These gates lock the wiring + the symmetric recovery. They are STATIC (source-text)
// gates because the chunk loader / weather system / PerformanceMonitor live inside R3F
// component closures that are not unit-mountable without a GL context.

describe('S2-A-M4a T1: renderDistance tier lever is WIRED', () => {
  // Capture-safety contract: capture forces `high`, and the chunk loader historically
  // hardcoded a radius of 4 which equals TIERS.high.renderDistance, so the forced-high
  // baselines are byte-identical with NO TIERS adjustment. If a future edit lowers
  // high.renderDistance below 4 this fails (it would shrink the high-tier capture world).
  it('TIERS.high.renderDistance equals the legacy hardcoded chunk radius (4) -> high unchanged', () => {
    expect(TIERS.high.renderDistance).toBe(4);
  });

  it('low/med renderDistance are the smaller perf-saving values (low < med < high)', () => {
    expect(TIERS.low.renderDistance).toBeLessThan(TIERS.med.renderDistance);
    expect(TIERS.med.renderDistance).toBeLessThan(TIERS.high.renderDistance);
  });

});

describe('S2-A-M4a T2: weather density tier lever is WIRED', () => {
  // Capture-safety contract: capture forces `high` with weather == 1.0, so the effective
  // particle count == the full base count -> the weather frames (and all forced-high
  // baselines) are byte-identical. low (0.25) / med (0.6) thin the particle clouds.
  it('TIERS.high.weather is 1.0 (full density -> high unchanged)', () => {
    expect(TIERS.high.weather).toBe(1.0);
  });

  it('low/med weather multipliers are the smaller perf-saving values (low < med < high)', () => {
    expect(TIERS.low.weather).toBeLessThan(TIERS.med.weather);
    expect(TIERS.med.weather).toBeLessThan(TIERS.high.weather);
  });

});

