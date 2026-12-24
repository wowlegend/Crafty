// thrown.ts: the light a mission's prizes throw, as it is seen: the rings of the Toll and the sunstone's flash, this player's own and their friends'
// (powers/mirror.ts tells and hears of them). What they do is done by whoever threw them (bell/run.ts, sunstone.ts).
import type { Point } from '../types/place.ts';

export interface Rung extends Point { t: number }
/** The last few rings of a Toll, and when each was rung. */
export const rung: Rung[] = [];
export const RINGS = 3;
export function ringSeen({ x, y, z }: Point, t: number) { rung.push({ x, y, z, t }); if (rung.length > RINGS) rung.shift(); }

/** A flash: from where, which way and when. */
export interface Flash { at: Point | null; dir: Point; t: number }
export const noFlash = (): Flash => ({ at: null, dir: { x: 0, y: 0, z: 1 }, t: -Infinity });
export const theirFlash = noFlash();
export function flashSeen(f: Flash, at: Point, dir: Point, t: number) { f.at = { x: at.x, y: at.y, z: at.z }; f.dir = { x: dir.x, y: dir.y, z: dir.z }; f.t = t; }
