import { describe, it, expect } from 'vitest';
import { nearestLandmark, nearestShrine } from '../../src/world/shrines.js';

describe('nearestShrine: where the compass, the map, the beam and the objective send the player', () => {
  it('from home it is the shrine that can be lit, past the stone arch that stands nearer', () => {
    expect(nearestLandmark(0, 0, 16), 'SETUP: no arch stands nearer than the first shrine any more').toMatchObject({ type: 1 });
    expect(nearestShrine(0, 0)).toMatchObject({ worldX: 40, worldZ: -104, type: 0 });
  });
  it('with that one lit it is the next one still dark, never an arch', () => {
    expect(nearestShrine(40, -104, 16, (k) => k === '2_-7')).toMatchObject({ worldX: 104, worldZ: -72, type: 0 });
    for (let x = -800; x <= 800; x += 160) for (let z = -800; z <= 800; z += 160) expect(nearestShrine(x, z)?.type ?? 0, `from (${x}, ${z})`).toBe(0);
  });
});
