import { expect, it } from 'vitest';
import * as THREE from 'three';
import { CHUNK_SIZE, chunkOf } from '../world/chunkLayout.ts';
import { makeWorldNoise } from '../world/worldNoise.ts';
import { computeHeight } from '../world/heightAt.ts';
import { homeCaves } from '../world/caves/where.ts';
import { sleeve, wayInto, wayIntoSkull, type Way } from './wayIn.ts';
import { wanted } from './MouthRock.tsx';
import { CAVE_FLOOR, MOUTH } from './maps/cave.ts';

/** Of a sheaf of looks from places before a mouth (`out` is the way they stand off in, `at` the mouth's middle), how many there are and how many go through the rock behind it. */
function looks(way: Way, at: THREE.Vector3, out: THREE.Vector3) {
  const rock = new THREE.Mesh(sleeve(way), new THREE.MeshBasicMaterial()), side = new THREE.Vector3(out.z, 0, -out.x); // its front alone, as it is drawn
  rock.updateMatrixWorld();
  let all = 0, gone = 0;
  for (const turn of [-0.35, -0.15, 0, 0.15, 0.35]) for (const s of [-1.2, -0.4, 0.4, 1.2]) for (const up of [-1, 0, 1]) {
    const eye = at.clone().addScaledVector(out, 60 * Math.cos(turn)).addScaledVector(side, 60 * Math.sin(turn)).setY(at.y + 3), to = at.clone().addScaledVector(side, s).setY(at.y + up).sub(eye);
    all++;
    if (!new THREE.Raycaster(eye, to.normalize()).intersectObject(rock)[0]) gone++;
  }
  return { all, gone };
}

it.each([12345, 940422544, 33614])('no look into a mouth of world %i goes through the hill, though none of the cave itself is drawn', (seed) => {
  const { noise2D } = makeWorldNoise(seed), ground = (x: number, z: number) => computeHeight(noise2D, Math.floor(x), Math.floor(z)).baseHeight;
  for (const cave of homeCaves(noise2D)) {
    const way = wayInto(cave, ground);
    expect(looks(way, new THREE.Vector3(0, 1.8, 0), new THREE.Vector3(-cave.into.x, 0, -cave.into.z)), cave.id).toEqual({ all: 60, gone: 0 });
    // Nor does it stand out of the hill, where it would be seen from outside.
    const p = sleeve(way).getAttribute('position'), { x, y, z } = cave.mouth;
    for (let i = 0; i < p.count; i++) expect(p.getY(i) + y).toBeLessThan(ground(p.getX(i) + x, p.getZ(i) + z));
  }
});
it('nor one between the teeth of Skull Rock', () => {
  expect(looks(wayIntoSkull(() => 30), new THREE.Vector3(0, CAVE_FLOOR + 2.2, MOUTH.v - 3), new THREE.Vector3(0, 0, 1))).toEqual({ all: 60, gone: 0 });
});
it('it is there while a piece of the way in is not drawn, and only where the hill it is in is', () => {
  const chunks = [[0, 0], [0, 1]].map(([cx, cz]) => [`${cx}_${cz}`, cx, cz] as const), near = chunkOf(CHUNK_SIZE * 3), far = chunkOf(CHUNK_SIZE * -4);
  expect(wanted(chunks, new Set(['0_0', '0_1']), 0, near)).toBe(false);
  expect(wanted(chunks, new Set(['0_0', '0_1']), 0, far), 'the land leaves out its caves that far off').toBe(true);
  expect(wanted(chunks, new Set(['0_0']), 0, near), 'the land is not there yet').toBe(true);
  expect(wanted(chunks, new Set(), 0, near), 'a picture of the hill is drawn over it').toBe(false);
});
