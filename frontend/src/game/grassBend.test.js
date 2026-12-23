import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { writeBendSources, BEND_SLOTS, INACTIVE, EYE_TO_BEND_M } from './grassBend.js';

const me = { x: 10, y: 20, z: 30 };
const sources = (people, mobs) => {
  const slots = Array.from({ length: BEND_SLOTS }, () => new THREE.Vector3(1, 1, 1));
  writeBendSources(people, mobs, slots);
  return slots.map((v) => v.toArray());
};
const used = (slots) => slots.filter(([, y]) => y !== INACTIVE);

describe('what the grass bends around', () => {
  it('everyone playing first, at the height a mob stands, then the mobs', () => {
    const friend = { x: 14, y: 21, z: 30 };
    const slots = sources([me, friend], [{ position: new THREE.Vector3(1, 2, 3) }]);
    expect(used(slots)).toEqual([[10, 20 - EYE_TO_BEND_M, 30], [14, 21 - EYE_TO_BEND_M, 30], [1, 2, 3]]);
    expect(20 - EYE_TO_BEND_M, 'the player bends the grass from over their waist').toBeLessThan(19);
  });

  it('the mobs nearest the player when there are more than it has room for, wherever they stand in the list', () => {
    const mobs = Array.from({ length: 20 }, (_, i) => ({ position: new THREE.Vector3(10 + ((i * 7) % 20) + 1, 18, 30) }));
    mobs.push({ position: new THREE.Vector3(10.5, 18, 30) });
    const slots = sources([me], mobs);
    expect(slots.slice(1).map(([x]) => x)).toEqual([10.5, 11, 12, 13, 14, 15, 16]);
  });

  it('takes a position as a list too, and leaves out one that is no number without spending a slot', () => {
    const slots = sources([me], [{ position: null }, null, { position: [1, NaN, 2] }, { position: [1, 2] }, { position: [4, 5, 6] }]);
    expect(used(slots).slice(1)).toEqual([[4, 5, 6]]);
  });

  it('leaves no slot of the last frame behind, and one the shader skips where nobody is', () => {
    const slots = sources([], []);
    expect(slots).toHaveLength(BEND_SLOTS);
    for (const s of slots) expect(s).toEqual([INACTIVE, INACTIVE, INACTIVE]);
    expect(INACTIVE).toBeGreaterThan(9990);
    expect(used(sources([], [{ position: [5, 5, 5] }]))).toEqual([[5, 5, 5]]);
  });
});
