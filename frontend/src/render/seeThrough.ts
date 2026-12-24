// seeThrough.ts: a great body between the lens and the hero opens round the hero: the player sees whom they play and what they strike
// through its neck or its wing, whichever way it leans. The hole is one size on the screen, soft at its rim, and whatever comes nearer to
// the lens than an arm is gone. Its shadow stays whole. Bodies that can stand over a hero wear it, and the built places, whose pillars the
// camera goes by (never their floors): a pixel thrown away costs a phone its early depth test. seeThroughNode.ts draws it.
import { Vector3, Vector4, type PerspectiveCamera } from 'three';

/** Where the hero's middle is from the lens, in the camera's own space; `w`: how far the lens stands off, 0 in the hero's own eyes. */
export const sightline = { value: new Vector4(0, 0, -1, 0) };
/** How far the hole has opened into a cutaway, 0 to 1: a wall or a roof is in the way, and most of the picture would be of it. */
export const cutaway = { value: 0 };
/** The hole's half width at the hero, metres, and at the lens, and how much wider a cutaway is at each; how far before the hero it ends, a cutaway too; how near the lens nothing is drawn. */
export const HOLE = { hero: 1.45, lens: 0.2, heroCut: 1.5, lensCut: 2.3, short: 0.6, shortCut: -0.1, near: 1.3, ghost: 0.08 } as const;

/** The hero's middle, which the hole is round, over their soles, metres. */
export const MIDDLE = 1.12;
/** Of a place, what is lower than this from the hero's middle, metres, is what they stand on, and hides nobody: the lens stays over it (player/probe.ts lensFloor). */
export const FLOOR = -0.75;

const _p = new Vector3();
export function lookPast(camera: PerspectiveCamera, x: number, y: number, z: number, amount: number) {
  _p.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  sightline.value.set(_p.x, _p.y, _p.z, amount);
}
