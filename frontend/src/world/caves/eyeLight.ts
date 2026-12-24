// eyeLight.ts: how much of the sky's light comes to where the player is, 0 to 1: the terrain worker's own answer (light.ts), so what stands in a
// cave darkens by the same number as its walls. The page asks as the player moves and the ground changes, and the light follows as an eye does. What is seen from in there
// past the mouth stands in the day all the same, so it goes with where a thing is (`way`, render/skyLightNode.ts).
import { CHUNK_SIZE, chunkOf } from '../chunkLayout.ts';
import { playerPoint } from '../../game/playerPoint.ts';
import type { LightIs, ToLand } from '../landMessages.ts';
import type { Point } from '../../types/place.ts';

const ASK_EVERY_MS = 180;
/** Nearer than this to where it was last asked, on the same ground, the answer is the one there is, metres. In a cave it takes the worker some ten
 *  milliseconds to find, and what is dug waits behind it. */
const SAME_PLACE = 0.25;
/** Outside its light is whole by here, so nothing that is seen from the open is ever dimmed. */
const WHOLE = 0.42;
/** The least of the sky that is left where none comes. */
export const LEAST = 0.07;
/** The way out is kept in mind this far on, metres, past where the worker looks for it. */
const KEPT_M = 45;
/** The nearest the way out is taken to be, metres: in the mouth itself all there is is lit alike. */
const NEAREST = 3;

export const eyeLight = {
  /** What the worker last said. */
  told: 1,
  /** What it is drawn as now, LEAST to 1. */
  open: 1,
  /** The share of the sky's light at a point (x, y, z) of the world is x * way.x + y * way.y + z * way.z + way.w, no less than `open` and no more than 1. */
  way: { x: 0, y: 0, z: 0, w: 1 },
};
let out: Readonly<Point> | null = null;
const asked = { at: 0, x: NaN, y: NaN, z: NaN, ground: NaN };

/** Asks for the player's place, now and then; `ground` is a number that goes up as the ground changes (world/groundIndex.ts rev). */
export function askEyeLight(post: (msg: ToLand) => void, now: number, ground: number) {
  const p = playerPoint(null);
  if (!p || now - asked.at < ASK_EVERY_MS) return;
  if (ground === asked.ground && Math.hypot(p.x - asked.x, p.y - asked.y, p.z - asked.z) < SAME_PLACE) return;
  asked.at = now; asked.x = p.x; asked.y = p.y; asked.z = p.z; asked.ground = ground;
  const cx = chunkOf(p.x), cz = chunkOf(p.z);
  post({ type: 'light_at', payload: { cx, cz, x: p.x - cx * CHUNK_SIZE, y: p.y, z: p.z - cz * CHUNK_SIZE } });
}
/** Takes the answer. */
export function hearEyeLight(it: LightIs) {
  eyeLight.told = it.bright;
  const p = playerPoint(null);
  if (it.out) out = it.out;
  else if (!p || !out || Math.hypot(p.x - out.x, p.y - out.y, p.z - out.z) > KEPT_M) out = null;
}

const NOWHERE = { x: 0, y: 0, z: 0 };
/** Follows it, `delta` seconds on; answers what the sky's light is times where the player is. */
export function followEyeLight(delta: number) {
  const to = LEAST + (1 - LEAST) * Math.min(1, eyeLight.told / WHOLE), by = Math.min(1, delta * 2.6), { way } = eyeLight;
  eyeLight.open += (to - eyeLight.open) * by;
  if (Math.abs(to - eyeLight.open) < 0.002) eyeLight.open = to;
  // It grows from the player toward the way out, and is whole there and everywhere past it.
  const o = to < 1 ? out : null, p = playerPoint(null), d = o && p ? Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) : 0;
  const k = o && p && d > 0.01 ? (1 - to) / Math.max(d, NEAREST) / d : 0, from = o && p ? p : NOWHERE, at = o ?? NOWHERE;
  const x = (at.x - from.x) * k, y = (at.y - from.y) * k, z = (at.z - from.z) * k, w = k ? 1 - x * at.x - y * at.y - z * at.z : to;
  way.x += (x - way.x) * by; way.y += (y - way.y) * by; way.z += (z - way.z) * by; way.w += (w - way.w) * by;
  return eyeLight.open;
}
/** How deep in the dark the player is, 0 in the open to 1. */
export const inTheDark = () => 1 - (eyeLight.open - LEAST) / (1 - LEAST);
/** Whether no daylight comes to the player, nor is there a way out near enough to be looked through. */
export const seesNoWayOut = () => eyeLight.told === 0 && !out;
