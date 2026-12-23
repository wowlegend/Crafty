// spellRings.ts: a mission's own things under a spell: a bell, a mirror, the giant's crystal. They are no bodies and no ground, so whatever a
// spell reaches is asked of the mission by its place. A thing that is there takes the blow as it is asked, so ask once for each.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import type { Point } from '../types/place.ts';

/** `weight` is how hard: 1 a quick spell, `GREAT` one of the greatest, as much as a heavy blow, `TOUCH` what lies on it again and again. */
const ask = (x: number, y: number, z: number, weight: number) => GameMethods.mission?.struckBySpell?.(new THREE.Vector3(x, y, z), weight);
export const rings = (at: Point, weight = 1) => !!ask(at.x, at.y, at.z, weight);
export const GREAT = 2.4, TOUCH = 0.7;

/** The smallest of them, a mirror, is taken from 0.9 m off. */
const STEP_M = 1.3, RISE_M = 0.8;
/** Something that fills a round place, from the ground at `at` to `high` over it: the first thing in it, from the middle out, takes the blow. */
export function ringsRound(at: Point, r: number, high: number, weight = 1): boolean {
  if (!GameMethods.mission?.struckBySpell) return false;
  for (let out = 0; out <= r; out += STEP_M) {
    const n = Math.max(1, Math.round((out * Math.PI * 2) / STEP_M));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = at.x + Math.cos(a) * out, z = at.z + Math.sin(a) * out;
      for (let y = 0.3; y <= high; y += RISE_M) if (ask(x, at.y + y, z, weight) === true) return true;
    }
  }
  return false;
}
