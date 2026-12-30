// The Shadow Dragon's edge light (render/characterStyle.ts dragonEdge) has to draw its outline against the near black sky of its fight, in every phase.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { DRAGON_EDGE, dragonEdge } from '../../src/render/characterStyle.js';
import { PALETTE } from '../../src/theme/tokens.js';

// Linear relative luminance of an sRGB hex colour (Rec. 709), times a strength.
function luminance(hex, k = 1) {
  const c = new THREE.Color(hex); // three converts the hex to linear working colour
  return k * (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
}
// WCAG's contrast ratio: 3 is the floor for a large shape against its ground.
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const SKY = ['skyTop', 'skyMid', 'skyHorizon'].map((k) => PALETTE.obsidian[k]);

describe('the Shadow Dragon edge light', () => {
  it('draws the outline against the boss sky in every phase, at rest and downed', () => {
    for (let phase = 0; phase < DRAGON_EDGE.colors.length; phase++) {
      for (const downed of [false, true]) {
        const { color, strength } = dragonEdge(phase, downed);
        const edge = luminance(color, strength);
        for (const sky of SKY) expect(contrast(edge, luminance(sky)), `phase ${phase} downed ${downed} on ${sky}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
