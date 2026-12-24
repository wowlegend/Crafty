// What a colour gate measures with: the light on a flat face, and what of a colour reaches the screen. A helper: it asserts nothing.
//
//   THE LIGHT. A diffuse face sends back albedo / PI times what falls on it, as three has it: the ambient light, the hemisphere's
//   mix of ground and sky by how far the face looks up, and the one key light by its angle. No highlight: it only adds light.
//   THE FINISH (`displayed`) is the game's own, gradeNode and toneCurveNode of render/toneCurve.ts, worked out from their node
//   graphs, so it is what the screen shows whatever becomes of them. Bloom adds light only above its threshold and the vignette
//   leaves the middle of the picture alone; neither is here.
//
// OKLab/OKLCH from linear sRGB (Ottosson's matrices). Hue in degrees, [0, 360).
import * as THREE from 'three';
import { uniform } from 'three/tsl';
import { TERRAIN_SURFACE } from '../../src/world/terrainSurface.js';
import { gradeNode, toneCurveNode } from '../../src/render/toneCurve.ts';
import { moodRef, skyFrameRef } from '../../src/render/mood.js';
import { evalNode } from './_nodeEval.js';

/** sRGB hex -> linear [r, g, b], through three's ColorManagement (the same conversion the game's colours take). */
export const linearFromHex = (hex) => new THREE.Color(hex).toArray();

/** A THREE.Color (or an [r, g, b]) -> [r, g, b], linear. */
export function rgb(c) {
  return Array.isArray(c) ? [c[0], c[1], c[2]] : [c.r, c.g, c.b];
}

const scale = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The rig's irradiance terms, already multiplied by their intensities. Two frame shapes:
 *   a ScriptFrame (render/colourScript.js sampleScript): `ambient.color`, intensities BEFORE `exposure`, so the
 *     model multiplies by `frame.exposure`; the key is `frame.sun` when `frame.s >= 0`, else `frame.moon`.
 *   a SkyFrame (render/mood.js sampleMood): `ambient` is the colour, intensities already carry the exposure, and
 *     the key is `keyColor` x `keyIntensity`.
 */
const isScript = (frame) => !!frame.ambient.color;
const scriptKey = (frame) => (frame.s >= 0 ? frame.sun : frame.moon);
function rigOf(frame) {
  if (isScript(frame)) {
    const e = frame.exposure;
    const key = scriptKey(frame);
    return {
      ambient: scale(rgb(frame.ambient.color), frame.ambient.intensity * e),
      hemiSky: scale(rgb(frame.hemi.sky), frame.hemi.intensity * e),
      hemiGround: scale(rgb(frame.hemi.ground), frame.hemi.intensity * e),
      key: scale(rgb(key.color), key.intensity * e),
    };
  }
  return {
    ambient: scale(rgb(frame.ambient), frame.ambientIntensity),
    hemiSky: scale(rgb(frame.hemiSky), frame.hemiIntensity),
    hemiGround: scale(rgb(frame.hemiGround), frame.hemiIntensity),
    key: scale(rgb(frame.keyColor), frame.keyIntensity),
  };
}

/** Linear light off a flat face of `albedo` (a hex; grey stone) under `frame`; `keyDir` null = in shadow, the sky's light alone. */
export function stoneFaceUnder(frame, { normal = [0, 1, 0], keyDir = null, albedo = '#8C8C8C' } = {}) {
  const rig = rigOf(frame), n = unit(normal);
  let e = add(rig.ambient, mix(rig.hemiGround, rig.hemiSky, 0.5 * n[1] + 0.5));
  if (keyDir) e = add(e, scale(rig.key, Math.max(0, dot(n, unit(keyDir)))));
  return scale(mul(linearFromHex(albedo), e), (1 - TERRAIN_SURFACE.metalness) / Math.PI);
}

/** Land far off (render/air.ts), as a share of the horizon laid over it. */
export function hazed(c, horizon) {
  return mix(c, rgb(horizon), 0.55);
}

const seen = uniform(new THREE.Vector3()), saturation = uniform(0), contrast = uniform(0);
const finish = [[gradeNode, saturation, contrast], [toneCurveNode]]
  .reduce((lit, [fn, ...by]) => fn.shaderNode.jsFunc([lit, ...by]), seen);

/** What reaches the screen of the light `c` under `frame` (a ScriptFrame or a SkyFrame) and `mood`: linear [r, g, b] in [0, 1]. */
export function displayed(c, frame, mood = 0) {
  const was = [skyFrameRef.current, moodRef.current];
  skyFrameRef.current = isScript(frame) ? { ...was[0], keyColor: scriptKey(frame).color, daylight: frame.daylight, blood: 0 } : frame;
  moodRef.current = mood;
  seen.value.fromArray(c);
  saturation.value = frame.grade.saturation;
  contrast.value = frame.grade.contrast;
  try { return evalNode(finish).map((v) => Math.min(1, Math.max(0, v))); }
  finally { [skyFrameRef.current, moodRef.current] = was; }
}

/** Linear sRGB [r, g, b] -> { L, C, h, a, b } in OKLab / OKLCH (h in degrees, [0, 360)). */
export function oklch(c) {
  const [r, g, b] = c;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  const h = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { L, C, h, a: A, b: B };
}

/** Linear [r, g, b] -> the display's own values, 0 to 1. */
export const srgb = (c) => c.map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
/** ... and as bytes, for failure messages a person can picture. */
export const bytes = (c) => srgb(c).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
