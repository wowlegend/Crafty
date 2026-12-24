import { describe, it, expect } from 'vitest';
import { resolveChestHeights } from './chestHeights.ts';
import { altarOf, chestFloor, landFace } from '../world/chestSpot.ts';
import { seedClimate } from '../world/climate.ts';

describe('a chest settles onto the ground once the ground is there', () => {
  const chest = (y, resolved = false) => ({ id: 1, position: [4, y, 8], resolved });

  it('and an already settled list comes back as the same list, so nothing redraws', () => {
    const list = [chest(15), chest(60, true)];
    const { chests, changed } = resolveChestHeights(list, () => 64);
    expect(changed).toBe(1);
    expect(chests[0]).toMatchObject({ position: [4, 65, 8], resolved: true });
    expect(resolveChestHeights(chests, () => 64).chests).toBe(chests);
  });

  it('and waits while no ground has loaded under it', () => {
    for (const none of [null, NaN, 0, undefined]) {
      const list = [chest(15)];
      expect(resolveChestHeights(list, () => none).chests, String(none)).toBe(list);
    }
  });
});

describe('where a chest stands is where it is drawn', () => {
  // The Ember Rift's rock hangs over the shrine at (40, -104) of the first world: its chest was at the top of the rock to whoever pressed for it.
  it("a shrine's is on its altar, whatever hangs over it, and one in the open is on the land under a rock in the sky", () => {
    seedClimate(12345);
    const land = landFace(40, -104), altar = altarOf('2_-7');
    expect(altar.y - land).toBeGreaterThan(0.5);
    expect(altar.y - land).toBeLessThan(3);
    expect(chestFloor(40, -104, 98)).toBe(land);
    expect(chestFloor(40, -104, land + 4), 'a roof is a floor').toBe(land + 4);
    expect(chestFloor(40, -104, null)).toBe(null);
  });
});
