import { describe, it, expect } from 'vitest';

// v7-S3.4: fire is an upward TEARDROP (spellGeometry.buildFireTeardrop), not a symmetric icosahedron ball.
import { ENERGY_PROFILE } from '../../src/game/spellVisualProfiles.ts';
describe('v7-S3.4 fire teardrop silhouette', () => {
  it("fireball declares shape 'teardrop' (was 'sphere')", () => {
    expect(ENERGY_PROFILE.fireball.shape).toBe('teardrop');
  });
});

// v7-S3.5: ice = a SOLID faceted shard cluster (buildIceShards), NON-additive body + inverted-hull
// edge-bloom rim -- not the additive glow-ball it shared with fire.
describe('v7-S3.5 ice solid shard cluster', () => {
  it("iceball declares shape 'shards' (was 'crystal') + glowShape 'none' (no additive halo)", () => {
    expect(ENERGY_PROFILE.iceball.shape).toBe('shards');
    expect(ENERGY_PROFILE.iceball.glowShape).toBe('none');
  });
});

