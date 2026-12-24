import { Matrix4, Object3D, Vector3 } from 'three';
import type { Point } from '../types/place.ts';
import type { Dir } from './sunArc.ts';

// shadowAim.ts: where the sun's shadow map is drawn from. The map is a grid of texels laid over the world along the light, so a map
// redrawn 30 times a second crawls at every edge unless the grid keeps its place. Two rules keep it:
//  - it slides only in whole texels along its own axes, the light camera's right and up, never the world's;
//  - it turns only in steps of SUN_STEP_DEG, about the spot where it stands. The light itself follows the sun; only its shadow waits.

/** The least the sun turns before its shadows turn with it: a 10 m tree's shadow moves 5 cm, well inside its
 *  soft edge (render/sunShadowFilter.ts), so the shade creeps and never steps. */
export const SUN_STEP_DEG = 0.25;
const COS_STEP = Math.cos((SUN_STEP_DEG * Math.PI) / 180);

const ORIGIN = new Vector3();
const _key = new Vector3();
const _at = new Vector3();
const _axes = new Matrix4();
const snap = (v: number, step: number) => Math.round(v / step) * step;

export function makeShadowAim() {
  return {
    centre: new Vector3(), // the middle of the map, on the player's ground
    dir: new Vector3(), // unit, from the centre toward the light, as the map is drawn
    right: new Vector3(), up: new Vector3(), // the map's axes
    anchor: new Vector3(), // the corner of a texel that the grid is counted from
    held: false,
  };
}
export type ShadowAim = ReturnType<typeof makeShadowAim>;

/**
 * Aim the map for this frame. `pos` is the player's place, `keyDir` the light's direction, `extent` half the map's width
 * in metres and `texels` its width in texels.
 */
export function aimShadow(aim: ShadowAim, pos: Point | null | undefined, keyDir: Readonly<Dir>, extent: number, texels: number) {
  _key.fromArray(keyDir).normalize();
  if (!aim.held || aim.dir.dot(_key) <= COS_STEP) {
    aim.held = true;
    aim.dir.copy(_key);
    _axes.lookAt(_key, ORIGIN, Object3D.DEFAULT_UP); // as three turns the shadow's camera
    aim.right.setFromMatrixColumn(_axes, 0);
    aim.up.setFromMatrixColumn(_axes, 1);
    aim.anchor.copy(aim.centre);
  }
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) return aim; // before the first spawn
  const texel = (2 * extent) / texels;
  _at.set(pos.x, pos.y, pos.z).sub(aim.anchor);
  const across = snap(_at.dot(aim.right), texel), up = snap(_at.dot(aim.up), texel), along = _at.dot(aim.dir);
  aim.centre.copy(aim.anchor).addScaledVector(aim.right, across).addScaledVector(aim.up, up).addScaledVector(aim.dir, along);
  return aim;
}
