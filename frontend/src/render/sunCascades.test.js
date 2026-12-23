import { describe, it, expect } from 'vitest';
import { CASCADE_SPLITS, CASCADE_COUNT, cascadeData, writeBreaks, cascadeWidth, cascadeTexelsPerMetre, disposeCascades } from './sunCascades.js';
import { TIERS } from './quality.js';

// The one map these cascades replace under WebGPU: shadowMapSize over the loaded square, (renderDistance + 0.5) x 32 m.
const CASCADED = Object.keys(TIERS).filter((tier) => CASCADE_SPLITS[tier]);
const singleMapTexelsPerMetre = (tier) => TIERS[tier].shadowMapSize / ((TIERS[tier].renderDistance + 0.5) * 32);

describe('the sun cascades', () => {
  it('draw the shadows nearest the eye at least three times as sharp as the one map, at every cascaded tier', () => {
    for (const tier of CASCADED) {
      const [near] = cascadeTexelsPerMetre(CASCADE_SPLITS[tier], TIERS[tier].shadowMapSize);
      expect(near, tier).toBeGreaterThanOrEqual(3 * singleMapTexelsPerMetre(tier));
    }
  });

  it('reach past the loaded chunks, and draw the farthest ground no coarser than half the one map', () => {
    for (const tier of CASCADED) {
      const splits = CASCADE_SPLITS[tier];
      expect(splits.at(-1), tier).toBeGreaterThanOrEqual(TIERS[tier].renderDistance * 16);
      const texels = cascadeTexelsPerMetre(splits, TIERS[tier].shadowMapSize);
      expect(texels.at(-1), tier).toBeGreaterThanOrEqual(0.5 * singleMapTexelsPerMetre(tier));
    }
  });

  it('give every cascaded tier the same number of cascades, so a change between them rebuilds no shader', () => {
    for (const tier of CASCADED) expect(CASCADE_SPLITS[tier], tier).toHaveLength(CASCADE_COUNT);
  });

  it('leave low and med on the one map, so those devices draw one shadow pass a frame', () => {
    expect(CASCADE_SPLITS.low).toBeNull();
    expect(CASCADE_SPLITS.med).toBeNull();
    expect(CASCADED).toEqual(['high']);
  });

  it('build CSMShadowNode with splits read through `live`, so a change of splits moves them in place', () => {
    const live = { splits: [11, 28, 56] };
    const data = cascadeData(live);
    expect(data.mode).toBe('custom');
    expect(data.customSplitsCallback(3, 0.1, 56, [])).toEqual([11 / 56, 28 / 56, 1]);
    live.splits = CASCADE_SPLITS.high;
    expect(data.customSplitsCallback(3, 0.1, 72, [])).toEqual([10 / 72, 28 / 72, 1]);
  });

  it('hand CSMShadowNode ascending shares of the reach that end at one', () => {
    for (const tier of CASCADED) {
      const breaks = writeBreaks(CASCADE_SPLITS[tier], CASCADE_SPLITS[tier].at(-1), []);
      expect(breaks.at(-1)).toBe(1);
      for (let i = 1; i < breaks.length; i++) expect(breaks[i]).toBeGreaterThan(breaks[i - 1]);
    }
  });

  it('size a slice the way CSMShadowNode does: the far plane diagonal for a slice from the eye', () => {
    const t = Math.tan((75 * Math.PI) / 360);
    expect(cascadeWidth(0, 10)).toBeCloseTo(2 * Math.hypot(10 * t * 16 / 9, 10 * t), 6);
  });

  it('free every cascade light\'s shadow map with the node, so stepping onto high and off grows no GPU textures', () => {
    const disposed = [];
    const light = (n) => ({ shadow: { dispose: () => disposed.push(n) } });
    const node = { lights: [light('near'), light('mid'), light('far')], dispose: () => disposed.push('node') };
    disposeCascades(node);
    expect(disposed).toEqual(['near', 'mid', 'far', 'node']);
  });
});
