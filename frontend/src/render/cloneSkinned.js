import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const sameBones = (a, b) => a.bones.length === b.bones.length
  && a.bones.every((bone, i) => bone === b.bones[i])
  && a.boneInverses.every((m, i) => m.equals(b.boneInverses[i]));

/**
 * A copy of a skinned model with bones of its own. SkeletonUtils gives every mesh of the copy a skeleton of its own as
 * well, though a body, its face and its glow hang on the same bones: three then worked out and uploaded each character's
 * bones three times a frame. The meshes that stand on the same bones share one here.
 */
export function cloneSkinned(scene) {
  const root = clone(scene);
  const skeletons = [];
  root.traverse((/** @type {any} */ o) => {
    if (!o.isSkinnedMesh) return;
    const held = skeletons.find((s) => sameBones(s, o.skeleton));
    if (held) o.skeleton = held;
    else skeletons.push(o.skeleton);
  });
  return root;
}
