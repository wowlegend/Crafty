import { describe, it, expect } from 'vitest';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { monolithBoxes, landmarkBoxes } from '../../src/world/landmarkShapes.js';
import { landmarksInSight } from '../../src/world/landmarkField.js';

// SOTA M4 #8: the Blight-Heart lair (the climax destination) gets a PHYSICAL landmark -- an obsidian
// monolith + blight-violet beacon -- so it reads from afar (was an invisible coordinate: marker + spawn only).
describe('blight-heart monolith gates (M4 #8)', () => {
  it('the monolith stands taller than any shrine or arch, so it is the last landmark on the skyline', () => {
    const top = (boxes) => Math.max(...boxes.map((b) => b.position[1] + b.size[1] / 2));
    for (const baseY of [32, 60, 90]) {
      expect(top(monolithBoxes(baseY))).toBeGreaterThan(top(landmarkBoxes('shrine', baseY)));
      expect(top(monolithBoxes(baseY))).toBeGreaterThan(top(landmarkBoxes('arch', baseY)));
    }
  });
  it('is drawn from the lair site whether or not the lair chunk is loaded, and its violet light is real-play only', () => {
    const heart = landmarksInSight(0, 0).find((m) => m.kind === 'monolith');
    const { x, z } = blightHeartSite();
    expect([heart?.x, heart?.z]).toEqual([x, z]);
    const light = monolithBoxes(60).filter((b) => b.glow);
    expect(light).toHaveLength(1);
    expect(light[0].color).toBe('#A030F0');
    expect(light[0].glowInCapture).toBe(false);
  });
});
