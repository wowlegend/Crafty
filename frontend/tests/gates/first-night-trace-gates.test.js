import { describe, it, expect } from 'vitest';
import { distXZ, marchersAt, hostilesNear, traceRound } from '../../scripts/visual/_firstNight.mjs';
import { mobList } from '../../src/render/lookbookSeam.js';

/**
 * THE PLAYED NIGHT'S TRACE READS THE SEAM'S SHAPES (scripts/visual/_firstNight.mjs; DECISIONS item 797; item D+2). The
 * trace is what says why a played night stalled, and the night itself only runs on a GPU, in a job that is not required.
 * So the trace's readings are driven here on rows the seam's own mobList makes (render/lookbookSeam.js), the shape the
 * probe reads in the page: a reading that took a position for { x, y, z } would print NaN here first.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, 4 tests, each observed RED:
 *   T1 distXZ reads y for z -> "a marcher's distances are on the ground plane"
 *   T2 marchersAt lists every mob, not only the siege's -> "only the siege's members march, and a missing body reads null"
 *   T3 plausible-wrong: hostilesNear keeps the friendly too -> "the hostiles near the body, by type and place"
 *   T4 traceRound drops the rounding -> "a point is read to 0.1 m"
 *
 * NOT CHECKED HERE: that night() lists the siege's members by the ids mobs() gives (the probe's own run shows that).
 */
const mob = (id, type, x, y, z, hostile = true) => ({ id, type, health: 10, passive: !hostile, position: { x, y, z } });
const BRAZIER = [2.4, 60, 2.4];

describe('the played night trace', () => {
  const rows = mobList([mob(1, 'husk', 5.4, 61, 6.4), mob(2, 'husk', -20, 58, 2.4), mob(3, 'villager', 3, 61, 3, false)]);

  it('a marcher\'s distances are on the ground plane', () => {
    const [m] = marchersAt({ siege: { members: [{ id: 1 }] } }, rows, [2.4, 61, 2.4], BRAZIER);
    expect(m).toEqual({ x: 5.4, z: 6.4, brazierM: 5, bodyM: 5 });
    expect(distXZ([0, 100, 0], [3, -100, 4])).toBe(5);
  });

  it('only the siege\'s members march, and a missing body reads null', () => {
    const out = marchersAt({ siege: { members: [{ id: 2 }] } }, rows, null, BRAZIER);
    expect(out).toEqual([{ x: -20, z: 2.4, brazierM: 22.4, bodyM: null }]);
    expect(marchersAt({}, rows, null, BRAZIER)).toEqual([]);
  });

  it('the hostiles near the body, by type and place', () => {
    expect(rows.map((r) => r.hostile)).toEqual([true, true, false]);
    expect(hostilesNear(rows, [2.4, 61, 2.4], 10)).toEqual(['husk@5,61,6']);
    expect(hostilesNear(rows, [2.4, 61, 2.4], 30)).toEqual(['husk@5,61,6', 'husk@-20,58,2']);
  });

  it('a point is read to 0.1 m, anything else as read', () => {
    expect(traceRound([1.04, 2.96, -3.33])).toEqual([1, 3, -3.3]);
    expect(traceRound(null)).toBe(null);
    expect(traceRound(7.777)).toBe(7.777);
  });
});
