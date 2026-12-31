import type { BufferGeometry, Object3D, Skeleton, SkinnedMesh } from 'three';
import { Uint32BufferAttribute } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const sameBones = (a: Skeleton, b: Skeleton) => a.bones.length === b.bones.length
  && a.bones.every((bone, i) => bone === b.bones[i])
  && a.boneInverses.every((m, i) => m.equals(b.boneInverses[i]));

/** A file keeps a joint's number in a byte. three's WebGPU backend widens them as it first sends them, takes the changed
 *  shape for a new kind and builds every body's shader a second time, some 50 milliseconds. So they are wide from the start. */
export function widenJoints(geometry: BufferGeometry): void {
  const joints = geometry.getAttribute('skinIndex');
  if (joints && !(joints.array instanceof Uint32Array)) geometry.setAttribute('skinIndex', new Uint32BufferAttribute(joints.array, 4));
}

/**
 * A copy of a skinned model with bones of its own. SkeletonUtils gives every mesh of the copy a skeleton of its own as
 * well, though a body, its face and its glow hang on the same bones: three then worked out and uploaded each character's
 * bones three times a frame. The meshes that stand on the same bones share one here.
 */
export function cloneSkinned<Root extends Object3D>(scene: Root): Root {
  const root = clone(scene) as Root;
  const skeletons: Skeleton[] = [];
  root.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const o = node as SkinnedMesh;
    widenJoints(o.geometry);
    const held = skeletons.find((s) => sameBones(s, o.skeleton));
    if (held) o.skeleton = held;
    else skeletons.push(o.skeleton);
  });
  return root;
}
