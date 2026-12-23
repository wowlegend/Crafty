import { describe, it, expect } from 'vitest';
import { savePosition, liveShrines } from './saveSchema.js';
import { BASE_CAPSULE, BEAST_FORMS } from './beasts.js';

// What a save holds and gives back is tests/saves; here are the two parts that read something odd.
// A save stands a loaded player at the base capsule's centre (the load restores the base shape), so a save made in a form
// writes the centre the base capsule would have with its lower end where the form's is. The comet's centre is 0.18 m
// under the base's: loaded as the base's, it stood the capsule 0.13 m into the floor (round-2 dynamic review, finding A).
describe('savePosition', () => {
  const bodyIn = (shape, centre) => ({
    translation: () => ({ ...centre }),
    collider: () => ({ halfHeight: () => shape.halfHeight, radius: () => shape.radius }),
  });
  it('is the base capsule\'s centre with the lower end kept, in every form and in the base shape', () => {
    const feet = 30.05;
    for (const shape of [BASE_CAPSULE, ...Object.values(BEAST_FORMS)]) {
      const centre = { x: 4.25, y: feet + shape.halfHeight + shape.radius, z: -7.5 };
      const p = savePosition({ playerRigidBodyRef: { current: bodyIn(shape, centre) }, playerPosition: { x: 4, y: 32, z: -8 } });
      expect(p.x, `${shape.id || 'base'}: x moved`).toBe(4.25);
      expect(p.z, `${shape.id || 'base'}: z moved`).toBe(-7.5);
      expect(p.y, `${shape.id || 'base'}: the saved centre is not the base capsule's over the same feet`).toBeCloseTo(feet + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius, 6);
    }
  });
  it('is the store\'s playerPosition only with no body', () => {
    expect(savePosition({ playerRigidBodyRef: { current: null }, playerPosition: { x: 1, y: 2, z: 3 } })).toEqual({ x: 1, y: 2, z: 3 });
  });

  // A loaded save's spot is pending until the Player places the body there (store resumeSpawn): before the world is built
  // the body waits in the sky over the origin, then it is held. A save in that window wrote the sky over the save's spot.
  it('keeps a loaded save\'s spot while it is pending, and the body\'s once it is placed', () => {
    const sky = { translation: () => ({ x: 0, y: 120, z: 0 }), collider: () => ({ halfHeight: () => BASE_CAPSULE.halfHeight, radius: () => BASE_CAPSULE.radius }) };
    const pending = { x: 61.5, y: 33.2, z: -40.5 };
    expect(savePosition({ playerRigidBodyRef: { current: sky }, playerPosition: { x: 0, y: 121, z: 0 }, resumeSpawn: pending }),
      'a save while the load\'s spot is pending wrote where the body waits').toEqual(pending);
    expect(savePosition({ playerRigidBodyRef: { current: sky }, resumeSpawn: null }), 'presence: with nothing pending the body is the place').toEqual({ x: 0, y: 120, z: 0 });
  });
});

describe('the shrines of a save', () => {
  it('are read back as chunk keys, junk dropped, and none from a save before the record', () => {
    expect(liveShrines({ lit: ['9_4', 'x', 3, '9_4', '1_2_3', '-3_-1'] }).lit).toEqual(['9_4', '-3_-1']);
    expect(liveShrines({ reached: ['9_4'] }).lit).toEqual([]);
    expect(liveShrines(undefined).lit).toEqual([]);
  });
});
