// soar.ts: two of the four beasts have wings, and they carry (game/beasts.ts `soars`). The jump key held beats them and climbs; let go, one sails the way one looks and sinks
// slowly, and a look down is a dive. A boy of ten was a golden bird on his first evening, pressed Space, and it hopped: "a bird that can't fly" (playtest, 1 Jan 2027).
import { beastAct } from '../game/beastAct.ts';
import { getBeastForm } from '../game/beasts.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Wings } from './form.ts';
import type { Point } from '../types/place.ts';

/** They are on the wing from this far over the ground with the key held, metres, and down again at LANDS_M with it let go; over TOP_M of air they climb no more, in a new player's
 *  first fight over less, or it is over before they find down again. */
const OFF_M = 0.7, LANDS_M = 0.3, TOP_M = 48, FIRST_TOP_M = 9;
/** How fast what they ask for comes, and how long a power of the form has the body to itself, ms. */
const EASES = 3, POWER_MS = 900, BEAT_S = 0.46;
const air = { on: false, vx: 0, vy: 0, vz: 0, beat: 0 };
export const aloft = () => air.on;
/** The wings are gone, wherever they were: the next flight begins from the ground. */
export const wingsOff = () => { air.on = false; };

interface Sky { element: Parameters<typeof getBeastForm>[0]; /** How far down the ground is, or null where none is known. */ under: number | null; first: boolean; beats: (rate: number) => void }
/** One frame of it, m/s, or null for one on their feet. */
export function soar(w: Wings, yaw: number, pitch: number, { element, under, first, beats }: Sky, dt: number): Point | null {
  const wings = getBeastForm(element)?.soars, high = under ?? TOP_M;
  if (!wings || worldNow() - beastAct.from < POWER_MS || (air.on ? !w.up && high < LANDS_M : !w.up || high < OFF_M)) { air.on = false; return null; }
  const n = Math.max(1, Math.hypot(w.ahead, w.side)), ahead = w.ahead / n, side = w.side / n, s = Math.sin(pitch), down = Math.max(0, -s - 0.3);
  const mps = wings.mps * (1 + 0.55 * down * ahead), rises = high < (first ? FIRST_TOP_M : TOP_M);
  const vx = (-Math.sin(yaw) * ahead + Math.cos(yaw) * side) * mps, vz = (-Math.cos(yaw) * ahead - Math.sin(yaw) * side) * mps;
  const vy = w.up ? (rises ? wings.climb : 0) : -wings.sinks - Math.max(0, ahead) * down * mps * 1.3;
  if (!air.on) { air.on = true; air.vx = vx * 0.7; air.vz = vz * 0.7; air.vy = wings.climb * 0.7; air.beat = 0; }
  const k = 1 - Math.exp(-dt * EASES);
  air.vx += (vx - air.vx) * k; air.vy += (vy - air.vy) * k; air.vz += (vz - air.vz) * k;
  if (w.up && (air.beat -= dt) <= 0) { air.beat = BEAT_S; beats(1.25 - wings.mps * 0.02); }
  return { x: air.vx, y: air.vy, z: air.vz };
}
