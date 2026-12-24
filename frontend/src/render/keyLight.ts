// keyLight.ts: the one directional light, and which body it is: the sun by day, the moon by night, on the sun's own arc half a
// cycle later. One light and never two, so the shaders stay as they were built. It fades to 0 within HORIZON_FADE of the horizon
// on both sides, so the direction swaps only while it is dark, and the world is never lit from under the ground.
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
export const HORIZON_FADE = 0.06;
const _phase = { s: 0, rising: true, f: 0 };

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
 * Which body lights the world at `f`, from where, in what colour, how strongly (before exposure, as `frame`'s own sun and moon
 * are). `noonSunPos` is the sun at noon. `blood` (0..1, render/bloodSky.ts) lowers the disc in the sky and leaves its light on
 * the pale moon's arc: from the disc's own height the ground would take a quarter of the light, and every tree would lay its
 * shadow across the fight. Written into `out`.
 */
export function resolveKeyLight(noonSunPos: Readonly<Dir>, f: unknown, frame: Pick<ScriptFrame, 'sun' | 'moon'>, out = _out, blood = 0): KeyLight {
  const { s, f: ff } = solarPhase(f, _phase);
  sunArcDirection(noonSunPos, ff, out.sunDir);
  moonArcDirection(ff, out.moonDir, blood);
  const fade = THREE.MathUtils.smoothstep(Math.abs(s), 0, HORIZON_FADE);
  out.fade = fade; // for a light of another strength on the same arc (the dragon's, in mood.ts)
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
  return out;
}
