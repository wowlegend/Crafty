// A crowd's bones placed in one pass (flatBones.ts) stand just where three's own walk and springBones.ts put them.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FlatBones } from './flatBones.ts';
import { makeSprings, stepSprings } from './springBones.ts';

/** A body of twelve bones: a back, two limbs, and a tail of three loose ones. */
function body(flatly) {
  const top = new THREE.Group(), bones = [], add = (name, on, at) => { const b = new THREE.Bone(); b.name = name; b.position.set(...at); on.add(b); bones.push(b); return b; };
  const root = add('root', top, [0, 0.9, 0]), chest = add('chest', add('spine', root, [0, 0.2, 0.01]), [0, 0.25, 0]);
  for (const s of [-1, 1]) add(`hand${s}`, add(`fore${s}`, add(`arm${s}`, chest, [0.2 * s, 0.1, 0]), [0.25 * s, 0, 0]), [0.22 * s, 0, 0.02]);
  add('tail2', add('tail1', add('tail0', root, [0, 0, -0.1]), [0, -0.02, -0.2]), [0, 0, -0.2]);
  top.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones), place = new THREE.Group(), springs = makeSprings(top, [['tail0', 0.4, 0.3, 2], ['tail1', 0.3, 0.3, 3], ['tail2', 0.2, 0.2, 4]]);
  place.add(top);
  return { top, bones, skeleton, place, springs, flat: flatly ? new FlatBones(top, [skeleton], springs) : null };
}
const pose = ({ bones, top, place }, t) => {
  bones.forEach((b, i) => { b.quaternion.setFromEuler(new THREE.Euler(Math.sin(t * 3 + i) * 0.5, Math.sin(t * 2 + i * 2) * 0.4, Math.cos(t + i) * 0.3)); });
  bones[0].position.y = 0.9 + Math.sin(t * 5) * 0.05;
  top.position.z = Math.sin(t) * 0.3;
  place.position.set(t * 4, 2, -t * 3); place.rotation.y = t * 2; place.scale.setScalar(1.3);
};
/** The skin a mesh beside the bones gets from three: its matrices, in the body's own space. */
function threes(b) {
  b.skeleton.update();
  const home = b.place.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  return b.bones.flatMap((_, i) => m.fromArray(b.skeleton.boneMatrices, i * 16).premultiply(home).toArray());
}

describe('bones placed in one pass', () => {
  it('stand where three puts them, and the loose ones swing as they did', () => {
    const a = body(false), b = body(true);
    let swung = 0;
    for (let i = 0; i < 90; i++) {
      for (const o of [a, b]) { pose(o, i / 60); o.place.updateMatrixWorld(true); }
      const stiff = i < 45 ? null : a.bones.at(-1).getWorldQuaternion(new THREE.Quaternion());
      if (i >= 45) { stepSprings(a.springs, 1 / 60, i < 70 ? 1 : 0.25); swung = Math.max(swung, stiff.angleTo(a.bones.at(-1).getWorldQuaternion(new THREE.Quaternion()))); }
      b.flat.place(i < 45 ? null : b.place.matrixWorld, 1 / 60, i < 70 ? 1 : 0.25);
      b.skeleton.update();
      const want = threes(a);
      b.skeleton.boneMatrices.forEach((v, k) => { if (Math.abs(v - want[k]) > 0.004) expect(v, `frame ${i}, bone ${k >> 4}`).toBeCloseTo(want[k], 2); });
      const m = b.flat.worldOf(b.skeleton, 4, b.place.matrixWorld, new THREE.Matrix4()).elements;
      a.bones[4].updateWorldMatrix(true, false);
      a.bones[4].matrixWorld.elements.forEach((v, k) => expect(m[k]).toBeCloseTo(v, 3));
    }
    expect(swung).toBeGreaterThan(0.2);
  });

  it('are sent to the graphics card once for each pose, and tell where a hand is when asked', () => {
    const { skeleton, flat, bones, place } = body(true);
    skeleton.computeBoneTexture();
    skeleton.update();
    const v = skeleton.boneTexture.version;
    skeleton.update();
    expect(skeleton.boneTexture.version).toBe(v);
    bones[3].rotation.z = 1; // turned as angles, it still turns
    flat.place(null, 0);
    skeleton.update();
    expect(skeleton.boneTexture.version).toBe(v + 1);
    place.position.x = 5;
    const hand = bones[5].getWorldPosition(new THREE.Vector3()), m = flat.worldOf(skeleton, 5, place.matrixWorld, new THREE.Matrix4());
    expect(hand.distanceTo(new THREE.Vector3().setFromMatrixPosition(m))).toBeLessThan(1e-5);
  });

  it('are left out of the walk over the scene', () => {
    const { bones, place } = body(true), walk = vi.spyOn(bones[0], 'updateMatrixWorld');
    place.updateMatrixWorld(true);
    expect(walk).not.toHaveBeenCalled();
  });
});
