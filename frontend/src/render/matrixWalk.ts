// matrixWalk.ts: three's scene walk rebuilds every object's matrix every frame, and walks hidden subtrees all the same
// (Object3D.updateMatrixWorld; the WebGPU chain draws the scene twice a frame, so it walks twice). This stops it at a subtree's root.
import { Object3D } from 'three';

const walk = Object3D.prototype.updateMatrixWorld;

function walkShown(this: Object3D, force?: boolean) {
  if (this.visible) walk.call(this, force);
}

/** A ref for a group that hides itself while it has nothing to show: the walk skips it while hidden. */
export function skipWhileHidden(root: Object3D | null) {
  if (root) root.updateMatrixWorld = walkShown;
}
