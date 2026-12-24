import { describe, it, expect } from 'vitest';
import { HELD_REST } from './playerRender.jsx';

// The hands come back to the pose each thing they hold was made for.

describe('HELD_REST — one authored pose per held item', () => {
  it('holds finite numbers only', () => {
    for (const key of ['weapon', 'wand']) {
      for (const n of [...HELD_REST[key].position, ...HELD_REST[key].rotation]) {
        expect(Number.isFinite(n), `${key} carries a non-finite component`).toBe(true);
      }
    }
  });

  it('the two poses actually DIFFER — one shared pose is the bug wearing a table', () => {
    expect(HELD_REST.weapon.position).not.toEqual(HELD_REST.wand.position);
    expect(HELD_REST.weapon.rotation).not.toEqual(HELD_REST.wand.rotation);
  });

  it('is frozen, so the per-frame reset cannot mutate the table it resets to', () => {
    // The reset runs in useFrame. A writable table here would let one frame's write become every later
    // frame's rest pose, which is a worse version of the defect this replaced.
    expect(Object.isFrozen(HELD_REST)).toBe(true);
    expect(Object.isFrozen(HELD_REST.wand)).toBe(true);
    expect(Object.isFrozen(HELD_REST.wand.position)).toBe(true);
  });
});
