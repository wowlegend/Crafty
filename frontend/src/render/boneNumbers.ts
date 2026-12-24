// boneNumbers.ts: a body's bones as plain numbers beside the rest of what it is drawn with. three keeps them in a picture, four look-ups a bone and
// eight bones a corner, and a Mac takes a seventh of a second longer over any program that reads a picture there: the hero, their shadow and their
// ghosts each had one.
import { attribute, buffer, mat3, normalLocal, OnObjectUpdate, positionLocal, reference, tangentLocal } from 'three/tsl';
import type { Node, NodeBuilder, NodeFrame } from 'three/webgpu';
import type { BufferGeometry, Skeleton, SkinnedMesh } from 'three';

/** A hero has 45, the dragon 48. One number for all of them, so that they share a program. */
const BONES = 64;
/** `skeleton`'s matrices with room for BONES of them. */
export function roomy(skeleton: Skeleton) {
  const { boneMatrices: held } = skeleton;
  if (held!.length === BONES * 16 && !skeleton.boneTexture) return held!;
  const all = new Float32Array(BONES * 16);
  all.set(held!.subarray(0, all.length));
  skeleton.boneTexture?.dispose();
  skeleton.boneTexture = null;
  return skeleton.boneMatrices = all;
}
type Builder = NodeBuilder & { hasGeometryAttribute(name: string): boolean; needsPreviousData(): boolean };
/** Whether a body's program can do with this: no shape of it morphs, and nobody asks where it stood a frame ago. */
export function fits(builder: NodeBuilder) {
  const { object, geometry } = builder as unknown as { object: SkinnedMesh; geometry: BufferGeometry };
  return object.isSkinnedMesh && object.skeleton.bones.length <= BONES && !Object.keys(geometry.morphAttributes).length && !(builder as Builder).needsPreviousData();
}

const posed = new WeakMap<Skeleton, number>();
/** What three's `skinning` does, in a program that needs no last frame's bones. */
export function skinOn(given: NodeBuilder) {
  const builder = given as Builder;
  type M = Node<'mat4'>;
  const at = attribute('skinIndex', 'uvec4') as unknown as Node<'uvec4'>, by = attribute('skinWeight', 'vec4') as unknown as Node<'vec4'>;
  const bind = reference('bindMatrix', 'mat4', null) as unknown as M, back = reference('bindMatrixInverse', 'mat4', null) as unknown as M;
  const bones = buffer(roomy((builder.object as SkinnedMesh).skeleton), 'mat4', BONES) as unknown as { value: Float32Array; element(i: Node): M };
  OnObjectUpdate(({ object, frameId }: NodeFrame) => {
    const { skeleton } = object as SkinnedMesh;
    if (posed.get(skeleton) !== frameId) { posed.set(skeleton, frameId); skeleton.update(); }
    bones.value = roomy(skeleton);
  });
  const turn = bones.element(at.x).mul(by.x).add(bones.element(at.y).mul(by.y)).add(bones.element(at.z).mul(by.z)).add(bones.element(at.w).mul(by.w));
  const whole = back.mul(turn).mul(bind).toVar(), straight = mat3(whole);
  positionLocal.assign(whole.mul(positionLocal).xyz);
  if (builder.hasGeometryAttribute('normal')) normalLocal.assign(straight.mul(normalLocal));
  if (builder.hasGeometryAttribute('tangent')) tangentLocal.assign(straight.mul(tangentLocal));
}
