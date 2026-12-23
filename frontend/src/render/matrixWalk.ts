// matrixWalk.js — three's scene walk rebuilds every object's matrix every frame, and walks hidden subtrees and ones that
// never move all the same (Object3D.updateMatrixWorld, three r187; the WebGPU chain draws the scene twice a frame, so
// it walks twice). `matrixWorldAutoUpdate = false` still visits every child. These two stop the walk at a subtree's root.
import { Object3D } from 'three';

const walk = Object3D.prototype.updateMatrixWorld;
const stands = () => {};

function walkOnce(this: Object3D) {
  walk.call(this, true);
  this.updateMatrixWorld = stands;
}

/**
 * The subtree under `root` stands still: the next frame's walk places it once and later ones skip it whole. Call it again
 * after anything under it moved, came or went. For a subtree whose ancestors never move.
 */
export function holdStill(root: Object3D) {
  root.updateMatrixWorld = walkOnce;
}

function walkShown(this: Object3D, force?: boolean) {
  if (this.visible) walk.call(this, force);
}

/** A ref for a group that hides itself while it has nothing to show: the walk skips it while hidden. */
export function skipWhileHidden(root: Object3D | null) {
  if (root) root.updateMatrixWorld = walkShown;
}
