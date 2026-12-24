import { describe, it, expect } from 'vitest';
import { resolveChestHeights } from './chestHeights.ts';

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
