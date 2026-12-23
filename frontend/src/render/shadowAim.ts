import { Matrix4, Object3D, Vector3 } from 'three';
import type { Point } from '../types/place.ts';
import type { Dir } from './sunArc.ts';

// shadowAim.js: where the sun's shadow map is drawn from.
//
// The map is a grid of texels laid over the world along the light, and an edge is drawn where the grid samples it. Lay
// the grid down differently and every edge moves, so a map redrawn 30 times a second (render/shadowSchedule.js) crawls
// unless the grid keeps its place. Two rules keep it:
//   - It slides only in whole texels along ITS OWN axes, the light camera's right and up. Whole texels of the world's x
//     and z are fractions of a texel in the light's view, so snapping those moved every edge at each step of the player.
//   - It turns only in steps of SUN_STEP_DEG, about the spot where it stands. The sun moves 0.75 degrees a second, and a
//     grid that turned with it moved every edge at every redraw. The light itself follows the sun smoothly; only its
//     shadow waits.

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
 * in metres and `texels` its width in texels. `exact` turns the map to the light at once and counts the grid from the
 * world's origin, so that a captured frame owes nothing to the frames before it.
 */
export function aimShadow(aim: ShadowAim, pos: Point | null | undefined, keyDir: Readonly<Dir>, extent: number, texels: number, exact = false) {
  _key.fromArray(keyDir).normalize();
  if (exact) aim.centre.set(0, 0, 0);
  if (exact || !aim.held || aim.dir.dot(_key) <= COS_STEP) {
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
