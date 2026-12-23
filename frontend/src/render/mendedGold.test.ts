import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { crackBlock, SIDE } from './crackBlock.ts';
import { CRACK_REACH, CRACK_TILE, mendOf } from './mendedGold.ts';

describe('mended in gold', () => {
  it('cracks run on over the edge of the block, so a great stone shows no seam', () => {
    const b = crackBlock(CRACK_TILE, CRACK_REACH), at = (i: number, j: number, k: number) => b[(i + SIDE * (j + SIDE * k)) * 2];
    let inside = 0, across = 0;
    for (let j = 0; j < SIDE; j += 3) for (let k = 0; k < SIDE; k += 3) {
      inside = Math.max(inside, Math.abs(at(40, j, k) - at(41, j, k)));
      across = Math.max(across, Math.abs(at(SIDE - 1, j, k) - at(0, j, k)));
    }
    expect(across).toBeLessThan(inside * 1.6);
  });
  it('a mesh that says nothing wears none; one that says so rises from its own foot', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 1)), v = new THREE.Vector3();
    expect(mendOf(mesh, v).x).toBe(-1);
    mesh.userData.mended = 0.5;
    expect(mendOf(mesh, v).toArray()).toEqual([0.5, -2, 2]);
  });
});
