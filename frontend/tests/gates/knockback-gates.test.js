import { describe, it, expect } from 'vitest';
import { drainKnockback } from '../../src/game/shove.ts';

describe('a blow shoves what it hits', () => {
  const mob = (more = {}) => ({ health: 10, isStatic: false, knockback: [10, 0, 4], position: { x: 0, y: 0, z: 0 }, ...more });

  it('once, by the same distance whatever the frame took, and at once', () => {
    const m = mob();
    expect(drainKnockback([m])).toBe(1);
    expect([m.position.x, m.position.z]).toEqual([expect.closeTo(40 / 60), expect.closeTo(16 / 60)]);
    expect(m.snapSync, 'the model must jump with it, not ease after it').toBe(true);
    expect(drainKnockback([m]), 'the shove is spent').toBe(0);
  });

  it('not a corpse, not a villager, not a friend\'s monster', () => {
    const still = [mob({ health: 0 }), mob({ isStatic: true }), mob({ remote: true })];
    expect(drainKnockback([null, ...still])).toBe(0);
    expect(still.map((m) => m.position.x)).toEqual([0, 0, 0]);
  });
});
