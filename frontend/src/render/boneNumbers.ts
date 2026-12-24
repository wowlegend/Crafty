// boneNumbers.ts: a body's bones as plain numbers beside the rest of what it is drawn with. three keeps them in a picture, four look-ups a bone and
// eight bones a corner, and a Mac takes a seventh of a second longer over any program that reads a picture there: the hero, their shadow and their
// ghosts each had one.
import { attribute, buffer, mat3, normalLocal, OnObjectUpdate, positionLocal, positionPrevious, reference, tangentLocal, uniform } from 'three/tsl';
import type { Node, NodeBuilder, NodeFrame } from 'three/webgpu';
import { Matrix4, type BufferGeometry, type Skeleton, type SkinnedMesh } from 'three';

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
/** Whether a body's program can do with this: no shape of it morphs. */
export function fits(builder: NodeBuilder) {
  const { object, geometry } = builder as unknown as { object: SkinnedMesh; geometry: BufferGeometry };
  return object.isSkinnedMesh && object.skeleton.bones.length <= BONES && !Object.keys(geometry.morphAttributes).length;
}

type M = Node<'mat4'>;
type Bones = { value: Float32Array; element(i: Node): M };
interface Pose { frame: number; bones: Float32Array }
interface Stand { frame: number; now: Matrix4; before: Matrix4 }
/** When each skeleton was last posed and how it stood before that; and what each body was bound by, now and a frame ago. */
const poses = new WeakMap<Skeleton, Pose>(), stands = new WeakMap<SkinnedMesh, Stand>();
function posed(skeleton: Skeleton, frame: number) {
  let pose = poses.get(skeleton);
  if (pose?.frame === frame) return pose;
  if (pose) pose.bones.set(roomy(skeleton));
  skeleton.update();
  if (!pose) poses.set(skeleton, pose = { frame, bones: roomy(skeleton).slice() });
  pose.frame = frame;
  return pose;
}
function stood(body: SkinnedMesh, frame: number) {
  let s = stands.get(body);
  if (!s) stands.set(body, s = { frame, now: body.bindMatrixInverse.clone(), before: body.bindMatrixInverse.clone() });
  else if (s.frame !== frame) { s.frame = frame; s.before.copy(s.now); s.now.copy(body.bindMatrixInverse); }
  return s.before;
}

/** What three's `skinning` does. */
export function skinOn(given: NodeBuilder) {
  const builder = given as Builder, before = builder.needsPreviousData();
  const at = attribute('skinIndex', 'uvec4') as unknown as Node<'uvec4'>, by = attribute('skinWeight', 'vec4') as unknown as Node<'vec4'>;
  const bind = reference('bindMatrix', 'mat4', null) as unknown as M, back = reference('bindMatrixInverse', 'mat4', null) as unknown as M;
  const { skeleton } = builder.object as SkinnedMesh, room = roomy(skeleton);
  const bones = buffer(room, 'mat4', BONES) as unknown as Bones, bonesBefore = before ? buffer(room.slice(), 'mat4', BONES) as unknown as Bones : null;
  const backBefore = uniform(new Matrix4());
  OnObjectUpdate(({ object, frameId }: NodeFrame) => {
    const body = object as SkinnedMesh, pose = posed(body.skeleton, frameId);
    bones.value = roomy(body.skeleton);
    if (bonesBefore) { bonesBefore.value = pose.bones; backBefore.value.copy(stood(body, frameId)); }
  });
  const turn = ({ element }: { element(i: Node): M }) => element(at.x).mul(by.x).add(element(at.y).mul(by.y)).add(element(at.z).mul(by.z)).add(element(at.w).mul(by.w));
  if (bonesBefore) positionPrevious.assign((backBefore as unknown as M).mul(turn({ element: (i) => bonesBefore.element(i) }).mul(bind.mul(positionPrevious))).xyz);
  const whole = back.mul(turn({ element: (i) => bones.element(i) })).mul(bind).toVar(), straight = mat3(whole);
  positionLocal.assign(whole.mul(positionLocal).xyz);
  if (builder.hasGeometryAttribute('normal')) normalLocal.assign(straight.mul(normalLocal));
  if (builder.hasGeometryAttribute('tangent')) tangentLocal.assign(straight.mul(tangentLocal));
}
