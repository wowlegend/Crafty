// keyLight.js — the one directional light, and which body it is: the sun by day, the moon by night.
//
// PURE: no scene, no store.
//
// THE MOON IS THE SAME LIGHT ON ITS OWN VECTOR. The rig keeps exactly one directional light, so the light count never
// changes (no program relink) and shadows stay on all night. `moonArcDirection(f)` is the sun's own arc function
// (render/sunArc.js sunArcDirection) applied to `MOON_NOON` half a cycle later, so the moon is up exactly when the sun is
// down. The key's intensity fades to 0 within `|s| < HORIZON_FADE` on each side of the horizon, so the direction swaps
// only under a key of intensity 0: the world is never lit from under the ground, and never pops.
//
// `sunDir` IS ALWAYS THE SUN. Ore glow (world/oreGlow.js), leaf translucency (world/leafFeel.js), cloud shadows
// (render/cloudField.js) and the GodRays horizon gate all mean the SUN: at midnight they must see it under the ground,
// not the moon overhead. Only `keyDir` follows the body that lights the world.
//
// The fade window carries its own continuity bound: the key ramps from 0 to about 5 in seven seconds there, which is a
// ramp, not a pop; widening the fade further would dim the golden key.
import * as THREE from 'three';
import { sunArcDirection, type Dir } from './sunArc.ts';
import { solarPhase, type ScriptFrame } from './colourScript.ts';

/** The moon's direction at its own noon: the painted moon's azimuth (render/skyDomeNodeMaterial.ts), raised to the sun's 32 deg. */
export const MOON_NOON: Readonly<Dir> = [0.284, 0.53, -0.799];
/**
 * How high a blood moon climbs, in degrees, on the same bearing: low enough that the huge disc (render/skyDomeNodeMaterial.ts) hangs
 * over the land inside a level gaze all night, where the pale moon rides out of the top of the frame.
 */
const BLOOD_MOON_DEG = 17;
/** The key fades to 0 within this much `s` of the horizon, on both sides. */
export const HORIZON_FADE = 0.105;
const _phase = { s: 0, rising: true, f: 0 };
/**
 * The light never rakes lower than this (the sine of about 11 degrees), though the disc in the sky goes all the way down: at a
 * true sunset every rise in the ground shades the next, and a golden hour is a dull green field under a bright sky.
 */
const KEY_LOW = 0.2;
/** Lift a direction's height smoothly to KEY_LOW as it nears the ground, and leave it alone from twice that up. */
function lift(d: Dir) {
  const y = d[1];
  if (y >= 2 * KEY_LOW) return;
  const up = KEY_LOW + (Math.max(y, 0) ** 2) / (4 * KEY_LOW), k = Math.sqrt((1 - up * up) / Math.max(1e-6, 1 - y * y));
  d[0] *= k; d[1] = up; d[2] *= k;
}

const DEG = Math.PI / 180;
const FLAT = Math.hypot(MOON_NOON[0], MOON_NOON[2]);
const MOON_DEG = Math.atan2(MOON_NOON[1], FLAT) / DEG;
const _noon: Dir = [0, 0, 0];

/** The moon's unit direction at cycle fraction `f`: the sun's arc on MOON_NOON, half a cycle behind. `blood` (0..1) is
 *  how far its noon has come down toward BLOOD_MOON_DEG. */
export function moonArcDirection(f: unknown, out: Dir = [0, 0, 0], blood = 0): Dir {
  const e = (MOON_DEG + (BLOOD_MOON_DEG - MOON_DEG) * blood) * DEG;
  _noon[0] = (MOON_NOON[0] / FLAT) * Math.cos(e);
  _noon[1] = Math.sin(e);
  _noon[2] = (MOON_NOON[2] / FLAT) * Math.cos(e);
  return sunArcDirection(_noon, solarPhase(f, _phase).f - 0.5, out);
}

export interface KeyLight { sunDir: Dir; moonDir: Dir; keyDir: Dir; keyIsMoon: boolean; keyColor: THREE.Color; keyIntensity: number; fade: number }
/** A fresh result to write into (persistent arrays and one Color; nothing is allocated per frame). */
export function makeKeyLight(): KeyLight {
  return { sunDir: [0, 0, 0], moonDir: [0, 0, 0], keyDir: [0, 0, 0], keyIsMoon: false, keyColor: new THREE.Color(), keyIntensity: 0, fade: 1 };
}

const _out = makeKeyLight();
const copy3 = (dst: Dir, src: Dir) => { dst[0] = src[0]; dst[1] = src[1]; dst[2] = src[2]; return dst; };

/**
 * PURE. Which body keys the world at `f`, from where, in what colour, how strongly. `frame` is a ScriptFrame
 * (render/colourScript.js sampleScript): its `sun` and `moon` carry colour and intensity BEFORE exposure, and so does
 * `keyIntensity` here. `noonSunPos` is the mood's noon sun vector (render/mood.js MOOD_SCALARS). Writes into `out`
 * (a persistent scratch when omitted: read or copy it before the next call). `blood` (0..1, render/bloodSky.ts) lowers
 * the disc in the sky and leaves its light on the pale moon's arc: from the disc's own height the ground would take a
 * quarter of the light, and every tree would lay its shadow across the fight.
 */
export function resolveKeyLight(noonSunPos: Readonly<Dir>, f: unknown, frame: Pick<ScriptFrame, 'sun' | 'moon'>, out = _out, blood = 0): KeyLight {
  const { s, f: ff } = solarPhase(f, _phase);
  sunArcDirection(noonSunPos, ff, out.sunDir);
  moonArcDirection(ff, out.moonDir, blood);
  const fade = THREE.MathUtils.smoothstep(Math.abs(s), 0, HORIZON_FADE);
  out.fade = fade; // the horizon fade alone, for a caller that keys an intensity of its own (the boss state's, in mood.js)
  if (s >= 0) {
    out.keyIsMoon = false;
    copy3(out.keyDir, out.sunDir);
    out.keyColor.copy(frame.sun.color);
    out.keyIntensity = frame.sun.intensity * fade;
  } else {
    out.keyIsMoon = true;
    moonArcDirection(ff, out.keyDir);
    out.keyColor.copy(frame.moon.color);
    out.keyIntensity = frame.moon.intensity * fade;
  }
  lift(out.keyDir);
  return out;
}
