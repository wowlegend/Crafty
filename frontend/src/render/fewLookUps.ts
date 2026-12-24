// fewLookUps.ts: where a corner stands, found without a picture of numbers. three keeps a batch's places and a body's bones in such pictures, and a Mac
// takes a seventh of a second longer over a program for every kind of picture a stage of it reads.
import { NodeMaterial, VelocityNode, type Node, type NodeBuilder, type NodeFrame } from 'three/webgpu';
import { modelViewMatrix, OnObjectUpdate, positionLocal, positionPrevious, varying } from 'three/tsl';
import type { BatchedMesh, Camera, SkinnedMesh } from 'three';
import { fits, skinOn } from './boneNumbers.ts';

/** `standsStill`: a batch whose every piece lies where its corners say, as the land's do (world/landMesh.ts). */
type Drawn = Omit<BatchedMesh & SkinnedMesh, 'isBatchedMesh' | 'isSkinnedMesh'> & { isBatchedMesh?: boolean; isSkinnedMesh?: boolean; readonly standsStill?: true; _updateDrawParameters(camera: Camera): void };

let installed = false;
export function installFewLookUps() {
  if (installed) return;
  installed = true;
  movedByCorners();
  const P = NodeMaterial.prototype as unknown as { setupPosition(builder: NodeBuilder): unknown }, real = P.setupPosition;
  P.setupPosition = function setupPosition(builder) {
    const drawn = builder.object as unknown as Drawn, still = !!drawn.standsStill, body = !still && fits(builder);
    if (!still && !body) return real.call(this, builder);
    if (body) skinOn(builder);
    const what = still ? 'isBatchedMesh' : 'isSkinnedMesh', was = Object.getOwnPropertyDescriptor(drawn, what)!;
    Object.defineProperty(drawn, what, { value: false, configurable: true }); // three would do it over again
    try { return real.call(this, builder); } finally {
      Object.defineProperty(drawn, what, was);
      // What three's own look-up of a place does besides, and must do there: after the shadow map this draw waited for, which has ranges of its own.
      if (still) OnObjectUpdate(({ object, camera }: NodeFrame) => { (object as unknown as Drawn)._updateDrawParameters(camera!); });
    }
  };
}

/** Where a thing stood a frame ago against where it stands, worked out at its corners: three asks four matrices of every pixel for it. */
function movedByCorners() {
  type V = VelocityNode & { previousCameraViewMatrix: Node<'mat4'>; previousModelWorldMatrix: Node<'mat4'>; previousProjectionMatrix: Node<'mat4'>; currentProjectionMatrix: Node<'mat4'> };
  VelocityNode.prototype.setup = function setup(this: V) {
    const now = varying(this.currentProjectionMatrix.mul(modelViewMatrix.mul(positionLocal)).xyw, 'vClip');
    const before = varying(this.previousProjectionMatrix.mul(this.previousCameraViewMatrix.mul(this.previousModelWorldMatrix.mul(positionPrevious))).xyw, 'vClipBefore');
    return now.xy.div(now.z).sub(before.xy.div(before.z));
  };
}
