// An idle mob strolls: another way each time, and the same ways again under the same seed.
import { describe, it, expect } from 'vitest';
import { rollWander } from './mobWander.js';

const SEED = 'wander';
const at = (extra = {}) => ({ id: 7, x: 10, z: -4, wanderSeed: SEED, ...extra });

/** Run `n` consecutive re-rolls the way the worker does, threading the counter back in. */
function sequence(n, base = {}) {
  const out = [];
  let roll = 0;
  for (let i = 0; i < n; i++) {
    const w = rollWander(at({ ...base, wanderRoll: roll }));
    roll = w.wanderRoll;
    out.push(w);
  }
  return out;
}

describe('rollWander — seeded, and actually wandering', () => {
  it('successive re-rolls DIFFER — the defect was that they did not', () => {
    const seq = sequence(6);
    const headings = new Set(seq.map((w) => `${w.targetX.toFixed(6)},${w.targetZ.toFixed(6)}`));
    expect(headings.size, 'every re-roll produced the same target — the mob repeats one hop forever').toBeGreaterThan(3);
    const timers = new Set(seq.map((w) => w.moveTimer.toFixed(6)));
    expect(timers.size, 'every re-roll produced the same timer').toBeGreaterThan(3);
  });

  it('the mob does not freeze — over many rolls it sometimes moves and sometimes rests', () => {
    // The cruellest form of the bug: a mob whose second draw was <= 0.3 had isMoving false on EVERY roll
    // and stood still for its entire life, which reads as an AI bug rather than an RNG bug.
    const moving = sequence(40).filter((w) => w.isMoving).length;
    expect(moving, 'the mob never moves').toBeGreaterThan(0);
    expect(moving, 'the mob never rests either — the draw is not being consulted').toBeLessThan(40);
  });

  it('is REPRODUCIBLE across runs — the property a replay actually needs', () => {
    // Varying WITHIN a run and identical ACROSS runs are not in tension; the old code had neither.
    expect(sequence(5)).toEqual(sequence(5));
  });

  it('two mobs re-rolling at the same moment do not march in lockstep', () => {
    // Processing order can change between runs, which is why the stream is keyed per mob in the first
    // place. Different ids must give different draws or the whole herd shares one heading.
    const a = rollWander({ id: 1, x: 0, z: 0, wanderRoll: 3, wanderSeed: SEED });
    const b = rollWander({ id: 2, x: 0, z: 0, wanderRoll: 3, wanderSeed: SEED });
    expect(a.moveTimer).not.toBeCloseTo(b.moveTimer, 6);
  });

  it('it strolls three to eight metres, any way there is, and rests where it stands', () => {
    const strolls = sequence(60), ways = new Set();
    for (const w of strolls) {
      const dx = w.targetX - 10, dz = w.targetZ + 4, far = Math.hypot(dx, dz);
      expect(w.moveTimer > 1.9 && w.moveTimer < 6.1).toBe(true);
      if (!w.isMoving) { expect(far).toBe(0); continue; }
      expect(far > 2.99 && far < 8.01, `${far} m`).toBe(true);
      ways.add(`${Math.sign(dx)},${Math.sign(dz)}`);
    }
    expect(ways.size).toBe(4);
  });
});
