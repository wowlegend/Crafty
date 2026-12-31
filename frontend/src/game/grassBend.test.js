import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { collectBendSources, BEND_SLOTS, INACTIVE } from './grassBend.js';

describe('collectBendSources', () => {
  const P = { x: 10, y: 20, z: 30 };

  it('never overflows the 8 slots the shader declares, and gives them to the mobs nearest the player', () => {
    const mobs = Array.from({ length: 50 }, (_, i) => ({ position: new THREE.Vector3(i, i, i) }));
    const slots = collectBendSources(P, mobs);
    expect(slots).toHaveLength(BEND_SLOTS);
    // The player stands over (10, 30): of the mobs along the diagonal, those at 17 to 23 are nearest.
    expect(slots.slice(1).map(([x]) => x).sort((a, b) => a - b)).toEqual([17, 18, 19, 20, 21, 22, 23]);
  });

  it('the player first, and what is left over stands nowhere: a slot at 0 would press the grass flat there', () => {
    const [player, mob, ...rest] = collectBendSources(P, [{ position: new THREE.Vector3(1, 2, 3) }]);
    expect([player, mob]).toEqual([[10, 20, 30], [1, 2, 3]]);
    expect(rest).toEqual(Array.from({ length: BEND_SLOTS - 2 }, () => [INACTIVE, INACTIVE, INACTIVE]));
    expect(collectBendSources(null, [])).toHaveLength(BEND_SLOTS);
  });
});
