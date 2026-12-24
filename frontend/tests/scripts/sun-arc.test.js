import { describe, it, expect } from 'vitest';
import { sunArcDirection, sampleMood, MOOD_SCALARS, SUN_ARC_SWING } from '../../src/render/mood.js';

/**
 * THE SUN'S ARC (render/sunArc.ts, re-exported by mood.ts): it rises, peaks and sets with the hour, on opposite horizons, and stands where each mood put it at noon. Its height
 * and its bearing are driven apart: a noon vector turned about a flat axis would set less than a quarter of the way through the day.
 */
const unit =(v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const elevDeg = (d) => (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI;

describe('sun arc geometry', () => {
  it('rises at dawn, peaks at noon, sets at dusk, and is below at midnight', () => {
    const noon = MOOD_SCALARS.explore.sunPos;
    expect(elevDeg(sunArcDirection(noon, 0))).toBeCloseTo(0, 6);      // dawn: on the horizon
    expect(elevDeg(sunArcDirection(noon, 0.5))).toBeCloseTo(0, 6);    // dusk: on the horizon
    expect(elevDeg(sunArcDirection(noon, 0.25))).toBeGreaterThan(20); // noon: up
    expect(elevDeg(sunArcDirection(noon, 0.75))).toBeLessThan(-20);   // midnight: down
  });

  it('is above the horizon across the whole DAY half and below across the night half', () => {
    // The property that rules out the great-circle construction. `isDayAtUnit` makes 0..0.5 the day.
    const noon = MOOD_SCALARS.explore.sunPos;
    let daySamples = 0;
    for (let f = 0.02; f < 0.5; f += 0.02) { daySamples++; expect(sunArcDirection(noon, f)[1], `f=${f}`).toBeGreaterThan(0); }
    expect(daySamples).toBeGreaterThan(10); // R3a — the loop must actually have run
    for (let f = 0.52; f < 1; f += 0.02) expect(sunArcDirection(noon, f)[1], `f=${f}`).toBeLessThan(0);
  });

  it('rises and sets on OPPOSITE horizons (a swing of zero would still "arc")', () => {
    const noon = MOOD_SCALARS.explore.sunPos;
    const dawn = sunArcDirection(noon, 0);
    const dusk = sunArcDirection(noon, 0.5);
    // Horizontal bearings must be roughly antiparallel: dot of the xz components clearly negative.
    const dot = dawn[0] * dusk[0] + dawn[2] * dusk[2];
    expect(dot).toBeLessThan(-0.5);
    expect(SUN_ARC_SWING).toBeGreaterThan(0);
  });

  it('at NOON returns the mood bearing unchanged — every existing look is preserved', () => {
    // This is what makes the arc a strict addition rather than a re-tune.
    for (const key of Object.keys(MOOD_SCALARS)) {
      const noon = MOOD_SCALARS[key].sunPos;
      const got = sunArcDirection(noon, 0.25);
      const want = unit(noon);
      for (let i = 0; i < 3; i++) expect(got[i], `${key}[${i}]`).toBeCloseTo(want[i], 9);
    }
  });

  it('always returns a unit vector, and survives junk input', () => {
    for (const f of [0, 0.3, 0.999, NaN, -2.5, 7.25]) {
      expect(Math.hypot(...sunArcDirection(MOOD_SCALARS.dusk.sunPos, f))).toBeCloseTo(1, 9);
    }
    for (const bad of [null, undefined, [1, 2], [NaN, 1, 2]]) {
      expect(Math.hypot(...sunArcDirection(bad, 0.3))).toBeCloseTo(1, 9);
    }
  });

  it('sampleMood is ADDITIVE — omitting the cycle leaves the historical fixed bearing', () => {
    const noArc = [...sampleMood(0).sunPos];
    expect(noArc).toEqual(MOOD_SCALARS.explore.sunPos); // byte-equal to the constant, not merely close
    const arced = [...sampleMood(0, 0).sunPos];          // dawn
    expect(arced[1]).toBeCloseTo(0, 6);                  // and the arc really did apply
  });

});
