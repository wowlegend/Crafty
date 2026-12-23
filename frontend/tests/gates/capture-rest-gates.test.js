import { describe, it, expect } from 'vitest';
import { drainKnockback, resolveChestHeights } from '../../src/game/captureRest.ts';

describe('a blow shoves what it hits', () => {
  const mob = (more = {}) => ({ health: 10, isStatic: false, knockback: [10, 0, 4], position: { x: 0, y: 0, z: 0 }, ...more });

  it('once, by the same distance whatever the frame took, and at once', () => {
    const m = mob();
    expect(drainKnockback([m], false)).toBe(1);
    expect([m.position.x, m.position.z]).toEqual([expect.closeTo(40 / 60), expect.closeTo(16 / 60)]);
    expect(m.snapSync, 'the model must jump with it, not ease after it').toBe(true);
    expect(drainKnockback([m], false), 'the shove is spent').toBe(0);
  });

  it('not a corpse, not a villager, not a friend\'s monster', () => {
    const still = [mob({ health: 0 }), mob({ isStatic: true }), mob({ remote: true })];
    expect(drainKnockback([null, ...still], false)).toBe(0);
    expect(still.map((m) => m.position.x)).toEqual([0, 0, 0]);
  });
});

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
