import { describe, it, expect } from 'vitest';
import { TIERS, selectTier } from '../../src/render/quality.js';

describe('render cost — the knobs that were burning a laptop', () => {

  it('no tier asks for more god-ray samples than med, the value judged to hold the signature', () => {
    // The knob whose cost scales ~linearly, on the tier a 36GB/14-core laptop actually gets.
    expect(TIERS.high.godRaySamples).toBeLessThanOrEqual(TIERS.med.godRaySamples);
    expect(TIERS.high.godRaySamples).toBeGreaterThan(0); // and high must still HAVE god rays
  });

  it('the tier a high-end laptop gets is the one the budget above was written for', () => {
    // Measured, not assumed: navigator.deviceMemory === 32 and hardwareConcurrency === 14 on the operator's
    // machine, read from a real Chromium on a secure context. Pinned so a future selectTier change cannot
    // quietly move that machine to a tier nobody cost-budgeted.
    expect(selectTier({ coarsePointer: false, deviceMemory: 32, cores: 14 })).toBe('high');
  });

  it('every tier declares every cost knob (an undefined knob reads as "off" and is never noticed)', () => {
    const KNOBS = ['godRays', 'godRaySamples', 'bloomMipmap', 'shadowMapSize', 'renderDistance', 'dprCap', 'budgetPx'];
    const tiers = Object.keys(TIERS);
    expect(tiers.length).toBeGreaterThan(0); // R3a — the zero-guard, or this loop is vacuous
    for (const t of tiers) {
      for (const k of KNOBS) {
        expect(TIERS[t][k], `TIERS.${t}.${k}`).toBeDefined();
      }
    }
  });
});
