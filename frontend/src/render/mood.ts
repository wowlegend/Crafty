// Mood/danger atmosphere model (spec §4), over the light and colour script.
//
// The world's light and colour come from the CLOCK: render/colourScript.js's six keys on the sun's elevation, with
// render/keyLight.js choosing the sun or the moon as the one directional light. A continuous `mood ∈ [0,2]` is only the
// DANGER OVERLAY on top: 0..1 a storm, 1..2 the obsidian boss state (colours from tokens.PALETTE.obsidian). Night is
// the clock's, not a mood. `sampleMood` resolves the
// whole frame; Atmosphere resolves it into `skyFrameRef` once per frame for every reader. `moodRef` is the single
// smoothed "current mood" — written by <Atmosphere>, read by the terrain shader.
import * as THREE from 'three';
import { PALETTE } from '../theme/tokens.js';
import { cycleFraction } from '../game/dayPhase.ts';
import { sampleScript, makeScriptFrame, setAoFloor, type Grade } from './colourScript.ts';
import { resolveKeyLight, makeKeyLight } from './keyLight.ts';
import { SUN_ARC_SWING, sunArcDirection, type Dir } from './sunArc.ts';
import { RIM } from './characterStyle.js';

// The smoothed current mood (module singleton). <Atmosphere> updates it each
// frame; src/world/Terrain.jsx reads it to drive the terrain `mood`/`timeOfDay`.
export const moodRef = { current: 0 };

// The sun direction <Atmosphere> resolved this frame (mood, day arc, the capture pin — all of it). Written
// there, once per frame; read by anything that must agree with the sky's sun, such as the terrain's cloud
// shadows. Re-deriving it elsewhere would duplicate the arc and the capture pin, and drift from them.
export const sunDirRef = { current: new THREE.Vector3(0.3, 0.6, 0.3).normalize() };
// The cloud cover <Atmosphere> set this frame (0..1; 0 for the sky-studio cards). The terrain's cloud shadows
// read it so there is never a shadow under a sky with no cloud in it.
export const cloudCoverRef = { current: 1 };
// The storm-lightning flash this frame (game/lightning.js flashLight; 0 = none) — <Atmosphere> adds it to the dome and,
// as white light, to the hemisphere's sky term (hemiWithFlash). Written by <LightningDriver> once per frame, read by
// <Atmosphere> — a transient ref, so a flash never re-renders React (Game-Loop Isolation).
export const lightningFlashRef = { current: 0 };

/** How far the world has lost its colour, 0 to 1: beside a broken place (missions/mend/Seal.tsx). Below 0 it is richer than itself. */
export const colourLossRef = { current: 0 };
const LOSS_DESAT = 0.5;

const STATES = ['explore', 'dusk', 'obsidian'] as const; // index === integer mood
export type MoodState = typeof STATES[number];

// Per-state lighting scalars (tunable). Colours are sourced from tokens.PALETTE.
interface Scalars { ambientIntensity: number; sunIntensity: number; fogDensity: number; fillIntensity: number; hemiIntensity: number; sunPos: Readonly<Dir> }
export const MOOD_SCALARS: Readonly<Record<MoodState, Scalars>> = {
  explore:  { ambientIntensity: 0.90, sunIntensity: 1.90, fogDensity: 0.0025, fillIntensity: 0.35, hemiIntensity: 0.55, sunPos: [-55, 48, -52] },
  dusk:     { ambientIntensity: 0.62, sunIntensity: 0.85, fogDensity: 0.0120, fillIntensity: 0.45, hemiIntensity: 0.30, sunPos: [-30, 40, -50] },
  obsidian: { ambientIntensity: 0.22, sunIntensity: 2.2, fogDensity: 0.0200, fillIntensity: 0.85, hemiIntensity: 0.8, sunPos: [-50, 30, -50] },
};

// ─────────────────────────────────────────────────────────────────────────────
// S1-D-M3: THE MAGIC-HOUR COLOUR SCRIPT (per-mood grade — Kevin taste-gate).
//
// This replaces the old GLOBAL static grade (HueSaturation 0.22 + BrightnessContrast
// 0.04/0.08) with a per-mood grade lerped on the continuous `mood`. It is delivered
// through the EXISTING composer effects (HueSaturation + BrightnessContrast), driven by
// the sampled-mood `grade` block below via refs in GameScene's <MoodGradeDriver>.
//
// DESIGN INTENT (premium, NOT candy):
//   explore  = MAGIC-HOUR — warm, gently LIFTED shadows (brightness +), tasteful (not
//              blown) saturation, soft contrast. The signature premium-warm read.
//   dusk     = cooler + slightly CRUSHED shadows (brightness −), a touch more contrast,
//              saturation pulled back so the mood is moodier, not gaudy.
//   obsidian = near-MONO desaturated, crushed shadows, dramatic contrast (boss dread).
//
// TUNING KNOBS (eyeball the re-captured explore frame, then nudge these):
//   saturation  HueSaturation.saturation  — colour intensity. Higher = punchier; too
//               high reads "candy". Explore 0.30 is the warm magic-hour ceiling (Kevin reversed the
//               restrained-NEUTRAL lock 2026-06-17 W2; was 0.20).
//   brightness  BrightnessContrast.brightness — shadow LIFT (+) / crush (−). The
//               magic-hour "lift" is explore's +0.09 (W2; was +0.05); obsidian crushes to −0.06.
//   contrast    BrightnessContrast.contrast — tonal punch. Dusk/obsidian add drama.
// The effect ranges are clamped/blended in MoodGradeDriver; all three are SAFE to retune
// without touching the shader. Capture-safe: mood is snapped in capture so grade is stable.
//
// The base grade is the colour script's, per key (render/colourScript.js); sampleMood reads only `obsidian` here, as
// the boss state's grade. tests/render/mood.test.js still pins `explore` against the old neutral lock.
export const MOOD_GRADE: Readonly<Record<MoodState, Grade>> = {
  explore:  { saturation: 0.30, brightness: 0.09, contrast: 0.06 }, // magic-hour: warm, lifted, tasteful
  dusk:     { saturation: 0.10, brightness: -0.02, contrast: 0.12 }, // cooler, slightly crushed, more punch
  obsidian: { saturation: 0.02, brightness: 0, contrast: 0.08 }, // the arena's dread is in its light, not in a grey wash
};

const lerp = THREE.MathUtils.lerp;

/**
 * Map (dangerLevel, weatherBoost) -> target mood in [0,2]: the larger of the two, clamped.
 *
 * NIGHT IS NOT DANGER. Flooring the mood at 1 by night would make every night the danger palette (a maroon land under
 * an orange horizon). Night is the colour script's, read from the clock (render/colourScript.js); the mood is only the
 * overlay a storm (0..1) or a boss (1..2) lays over it. An `isDay` argument is accepted and ignored.
 */
export function moodTarget({ dangerLevel = 0, weatherBoost = 0 }: { dangerLevel?: number; weatherBoost?: number } = {}) {
  return THREE.MathUtils.clamp(Math.max(Number(dangerLevel) || 0, Number(weatherBoost) || 0), 0, 2);
}

// The sun's arc lives in render/sunArc.js (it moved there so keyLight.js need not import this module); re-exported so
// every existing importer of mood.js is unchanged.
export { sunArcDirection };
/** @internal Exported for the tests that enumerate it. */
export { SUN_ARC_SWING };

/** The fractions capture renders at, DECLARED: noon for a day state, midnight for a night state. */
export const CAPTURE_SOLAR = { day: 0.25, night: 0.75 } as const;

/**
 * The cycle fraction a capture frame renders at: noon for a day state, midnight for a night state. Never "wherever the
 * boot clock stopped": a capture guard RESETS to a declared value (CLAUDE.md), and night is the clock's now, so a
 * night state pinned at noon would render daylight.
 */
export function captureCycle({ isDay = true }: { isDay?: boolean } = {}) {
  return isDay === false ? CAPTURE_SOLAR.night : CAPTURE_SOLAR.day;
}

/**
 * The cycle fraction live play renders at. A non-finite or non-number `gameTime` (a corrupt save, a NaN from a
 * division) is NOON, never `cycleFraction`'s 0: 0 is dawn, where the key light is 0, so a corrupt clock would render a
 * key-less world. `cycleFraction` itself keeps its 0, which two tests pin for the day-phase dial.
 */
export function liveCycle(gameTime: unknown) {
  return typeof gameTime === 'number' && Number.isFinite(gameTime) ? cycleFraction(gameTime) : CAPTURE_SOLAR.day;
}

// The storm overlay (mood 0..1, t1): fog density x(1 + STORM_FOG*t1), the sky's colours STORM_SKY_GREY*t1 of the way
// to their own luminance grey, the key x(1 - STORM_KEY_DIM*t1), stars x(1 - t1), grade saturation -STORM_DESAT*t1.
export const STORM_FOG = 2;
export const STORM_SKY_GREY = 0.4;
export const STORM_KEY_DIM = 0.4;
export const STORM_DESAT = 0.15;
// How much of a blood moon a full storm hides: some of it always shows, because that night is the warning it is.
const STORM_BLOOD_VEIL = 0.35;
/** The moonlight along an edge on a blood moon's night (linear, over 1: at the rim's usual strength a crimson no brighter
 *  than the pale rim is not seen; much over it, and every tree wears a neon line). */
const BLOOD_RIM = new THREE.Color('#ff2a22').multiplyScalar(1.15);
const PALE_RIM = new THREE.Color(RIM.color);
/** What a red moon's night multiplies leaves by: green under crimson light turns gold, and that night the Hearth is the
 *  one gold thing. The woods go to wine instead. */
const BLOOD_LEAF = new THREE.Color(0.46, 0.2, 0.4);
const PLAIN_LEAF = new THREE.Color(1, 1, 1);
// The boss state (mood 1..2, t2): every colour and scalar lerps to it, so at mood 2 the obsidian look replaces the
// script at ANY hour. Only the key's DIRECTION stays the clock's (and its intensity keeps the horizon fade).
const OBSIDIAN_FILL = '#FF3B5C';
// The arena's light: violet from above, ember from the ground, and a hard pale-rose key that cuts the dragon out.
const OB = {
  ambient: new THREE.Color('#6A5AA8'), fog: new THREE.Color(PALETTE.obsidian.fog),
  skyTop: new THREE.Color(PALETTE.obsidian.skyTop), skyMid: new THREE.Color(PALETTE.obsidian.skyMid),
  skyHorizon: new THREE.Color(PALETTE.obsidian.skyHorizon), hemiSky: new THREE.Color('#8A74D8'),
  hemiGround: new THREE.Color('#A8482E'), sun: new THREE.Color('#FFB8A4'), fill: new THREE.Color(OBSIDIAN_FILL),
};

/** What the sky is this frame: `sampleMood` says what each field means. */
export interface SkyFrame {
  ambient: THREE.Color; fog: THREE.Color; fill: THREE.Color; skyTop: THREE.Color; skyMid: THREE.Color; skyHorizon: THREE.Color; hemiSky: THREE.Color; hemiGround: THREE.Color;
  ambientIntensity: number; fogDensity: number; fillIntensity: number; hemiIntensity: number;
  sunPos: Dir; keyDir: Dir; moonDir: Dir; sunDir: Dir;
  keyColor: THREE.Color; keyIntensity: number; keyIsMoon: boolean; sunColor: THREE.Color;
  grade: Grade;
  blood: number; bloodMoon: number; rim: THREE.Color; leaf: THREE.Color;
  stars: number; glowColor: THREE.Color; glowStrength: number; motes: number; daylight: number; exposure: number; aoFloor: THREE.Color;
  storm: number;
}
/** A fresh SkyFrame (persistent Colors and arrays). `skyFrameRef.current` is one; `sampleMood`'s scratch is another. */
export function makeSkyFrame(): SkyFrame {
  return {
    ambient: new THREE.Color(), fog: new THREE.Color(), fill: new THREE.Color(),
    skyTop: new THREE.Color(), skyMid: new THREE.Color(), skyHorizon: new THREE.Color(),
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
    ambientIntensity: 0, fogDensity: 0, fillIntensity: 0, hemiIntensity: 0, sunPos: [0, 0, 0],
    grade: { saturation: 0, brightness: 0, contrast: 0 },
    keyDir: [0, 1, 0], keyColor: new THREE.Color(), keyIntensity: 0, keyIsMoon: false,
    moonDir: [0, -1, 0], sunDir: [0, 1, 0], sunColor: new THREE.Color(),
    blood: 0, bloodMoon: 0, rim: new THREE.Color(RIM.color), leaf: new THREE.Color(1, 1, 1),
    stars: 0, glowColor: new THREE.Color(), glowStrength: 0, motes: 0, daylight: 1, exposure: 1, aoFloor: new THREE.Color(),
    storm: 0,
  };
}

const _scratch = makeSkyFrame();
const _script = makeScriptFrame();
const _key = makeKeyLight();
const _noon: Dir = [0, 0, 0];
const _grey = new THREE.Color();

// Pull a colour `a` of the way toward its own Rec. 709 luminance grey (the storm's washed-out sky).
function greyToward(c: THREE.Color, a: number) {
  if (a <= 0) return c;
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return c.lerp(_grey.setRGB(y, y, y), a);
}

/**
 * Resolve the SKY FRAME for a continuous mood at a cycle fraction, written into `out` (a shared scratch when omitted: read
 * or copy it before the next call).
 *
 *   the base       render/colourScript.js at `cycle` (omitted -> noon), the key light from render/keyLight.js, and the
 *                  key's exposure on the rig's intensities and the dome's colours (decision 6; the fog colour is not
 *                  scaled). `exposure` is reported for reference; it is already applied.
 *   the storm      mood 0..1, the overlay above.
 *   the boss       mood 1..2, lerped to the obsidian state.
 *
 * Fields: everything the light rig, the dome, the grade and the land read. `keyColor` / `keyIntensity` / `keyDir` are
 * the directional light (the moon at night); `sunDir` / `sunColor` are the SUN at every hour (the billboard, ore glow,
 * leaves, cloud shadows, GodRays). There is no `sun` or `sunIntensity`: a stale reader of those fails loudly
 * (`Color.copy(undefined)` throws) instead of quietly reading the moon as the sun. `aoFloor` is recomputed from the
 * COMPOSED ambient, so the overlays carry it. `sunPos` is the mood's noon vector arced by the cycle, exactly as
 * before; with no cycle it is the noon vector itself. `storm` is the storm overlay's weight (t1, 0..1; a boss state
 * carries 1), which darkens the clouds' sunlit body: `daylight` does not move under a storm.
 *
 * `blood` (0..1, render/bloodSky.ts bloodAt) is how much of a blood moon's night it is. It turns the whole script (the
 * colours in bloodSky.ts) and lowers the moon; the frame carries it on as `blood`, for whoever
 * else shows that night, with `bloodMoon`, the red moon's own presence in the sky (veiled by a storm, gone under the
 * boss), `rim`, the moonlight along an edge, and `leaf`, the tint the woods take.
 */
export function sampleMood(mood: unknown, cycle?: number | null, out = _scratch, blood = 0) {
  const m = THREE.MathUtils.clamp(Number(mood) || 0, 0, 2);
  const f = cycle === undefined || cycle === null ? CAPTURE_SOLAR.day : cycle;
  // The noon sun vector: the three mood states' own, lerped on the mood exactly as before.
  const i = Math.min(Math.floor(m), 1), t = m - i;
  const sa = MOOD_SCALARS[STATES[i]].sunPos, sb = MOOD_SCALARS[STATES[i + 1]].sunPos;
  _noon[0] = lerp(sa[0], sb[0], t); _noon[1] = lerp(sa[1], sb[1], t); _noon[2] = lerp(sa[2], sb[2], t);
  const sc = sampleScript(f, _script, blood);
  const k = resolveKeyLight(_noon, f, sc, _key, blood);
  const t1 = Math.min(m, 1);
  const t2 = Math.max(0, m - 1);
  const e = sc.exposure;
  const ob = MOOD_SCALARS.obsidian, og = MOOD_GRADE.obsidian;

  out.ambient.copy(sc.ambient.color).lerp(OB.ambient, t2);
  out.ambientIntensity = lerp(sc.ambient.intensity * e, ob.ambientIntensity, t2);
  out.hemiSky.copy(sc.hemi.sky).lerp(OB.hemiSky, t2);
  out.hemiGround.copy(sc.hemi.ground).lerp(OB.hemiGround, t2);
  out.hemiIntensity = lerp(sc.hemi.intensity * e, ob.hemiIntensity, t2);
  out.fog.copy(sc.fog.color).lerp(OB.fog, t2);
  out.fogDensity = lerp(sc.fog.density * (1 + STORM_FOG * t1), ob.fogDensity, t2);
  greyToward(out.skyTop.copy(sc.sky.top).multiplyScalar(e), STORM_SKY_GREY * t1).lerp(OB.skyTop, t2);
  greyToward(out.skyMid.copy(sc.sky.mid).multiplyScalar(e), STORM_SKY_GREY * t1).lerp(OB.skyMid, t2);
  greyToward(out.skyHorizon.copy(sc.sky.horizon).multiplyScalar(e), STORM_SKY_GREY * t1).lerp(OB.skyHorizon, t2);
  out.fill.copy(OB.fill);
  out.fillIntensity = ob.fillIntensity * t2; // the base has no fill light

  out.keyColor.copy(k.keyColor).lerp(OB.sun, t2);
  out.keyIntensity = lerp(k.keyIntensity * e * (1 - STORM_KEY_DIM * t1), ob.sunIntensity * k.fade, t2);
  out.keyIsMoon = k.keyIsMoon;
  for (let j = 0; j < 3; j++) { out.keyDir[j] = k.keyDir[j]; out.sunDir[j] = k.sunDir[j]; out.moonDir[j] = k.moonDir[j]; }
  out.sunColor.copy(sc.sun.color).lerp(OB.sun, t2);
  out.glowColor.copy(sc.glow.color).lerp(OB.sun, t2);
  out.glowStrength = lerp(sc.glow.strength, 0, t2);

  out.blood = blood;
  out.bloodMoon = blood * (1 - STORM_BLOOD_VEIL * t1) * (1 - t2);
  out.rim.copy(PALE_RIM).lerp(BLOOD_RIM, blood);
  out.leaf.copy(PLAIN_LEAF).lerp(BLOOD_LEAF, blood);
  out.stars = sc.stars * (1 - t1);
  out.storm = t1; // the storm overlay's weight, for the clouds' sunlit body (render/cloudField.js cloudTint)
  out.motes = sc.motes * (1 - t2);
  out.daylight = sc.daylight * (1 - t2);
  out.exposure = lerp(e, 1, t2);
  out.grade.saturation = lerp(sc.grade.saturation - STORM_DESAT * t1, og.saturation, t2);
  out.grade.saturation -= LOSS_DESAT * colourLossRef.current;
  out.grade.brightness = lerp(sc.grade.brightness, og.brightness, t2);
  out.grade.contrast = lerp(sc.grade.contrast, og.contrast, t2);
  setAoFloor(out.aoFloor, out.ambient);

  // THE ARC. With a cycle, `sunPos` is the noon vector on its arc (the same unit vector as `sunDir`); with none, the noon
  // vector itself, the historical fixed bearing, so that call stays additive.
  if (cycle === undefined || cycle === null) { out.sunPos[0] = _noon[0]; out.sunPos[1] = _noon[1]; out.sunPos[2] = _noon[2]; }
  else sunArcDirection(_noon, f, out.sunPos);
  return out;
}

/**
 * THE ONE RESOLVED FRAME: <Atmosphere> resolves it in place once per frame; the dome, the light rig, the sun
 * billboard, the grade and the land read THIS instead of re-sampling the mood with no cycle. A reader that runs before
 * Atmosphere in a frame reads the previous frame's values (the script is continuous, and capture flushes frames before
 * every shot). It starts as the noon day frame, so nothing reads zeros before Atmosphere's first frame.
 */
export const skyFrameRef = { current: sampleMood(0, undefined, makeSkyFrame()) };
