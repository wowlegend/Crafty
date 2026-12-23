// The Shadow Dragon's edge light (render/characterStyle.js dragonEdge) against the sky it flies in. The boss fight
// replaces the clock's light with the obsidian state at every hour (render/mood.js), so the sky behind the dragon is the
// obsidian palette's, near black, at noon as at midnight; the edge has to draw its outline against that, in every
// phase, and burn brighter while the dragon is downed.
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

  it('burns brighter while the dragon is downed, the window to strike', () => {
    for (let phase = 0; phase < DRAGON_EDGE.colors.length; phase++) {
      expect(dragonEdge(phase, true).strength).toBeGreaterThanOrEqual(1.4 * dragonEdge(phase, false).strength);
    }
  });

  it('clamps a phase outside the fight to the nearest one', () => {
    expect(dragonEdge(-1).color).toBe(DRAGON_EDGE.colors[0]);
    expect(dragonEdge(9).color).toBe(DRAGON_EDGE.colors[2]);
    expect(dragonEdge(undefined).color).toBe(DRAGON_EDGE.colors[0]);
  });
});
