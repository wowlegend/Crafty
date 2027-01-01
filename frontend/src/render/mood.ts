// mood.ts: what the sky and the light are this frame. The hour gives them (render/colourScript.ts's six keys, with
// render/keyLight.ts choosing the sun or the moon as the one directional light); `mood`, 0 to 2, is only the danger laid over
// that: up to 1 a storm, from 1 to 2 the dragon's own light. Atmosphere resolves it once a frame into `skyFrameRef`, for
// everybody else to read.
import * as THREE from 'three';
import { PALETTE } from '../theme/tokens.js';
import { cycleFraction } from '../game/dayPhase.ts';
import { aoFloorColor } from '../world/biomeTable.ts';
import { lawHere } from '../world/climate.ts';
import { sampleScript, makeScriptFrame, type Grade } from './colourScript.ts';
import { resolveKeyLight, makeKeyLight } from './keyLight.ts';
import type { Dir } from './sunArc.ts';
import { afterglowAt, makeAfterglow, redden, type Afterglow } from './afterglow.ts';
import { eclipseNow } from './eclipse.ts';
import { skyWeather } from './skyWeather.ts';
import { RIM } from './characterStyle.js';
import { skyLevel } from './skyLight.ts';

/** The mood as it is now, on its way to moodTarget. Atmosphere writes it, and the refs below, once a frame. */
export const moodRef = { current: 0 };
/** Where the sky's sun stands, for whatever must agree with it. */
export const sunDirRef = { current: new THREE.Vector3(0.3, 0.6, 0.3).normalize() };
/** The lightning's flash this frame, 0 for none (LightningDriver.ts writes it). */
export const lightningFlashRef = { current: 0 };
/** A firework's light on the land this frame, 0 for none (Feast.tsx writes it). */
export const feastLight = { much: 0, colour: new THREE.Color() };

/** The most light a sky gives that a storm has closed. */
const SHUT_LIGHT = 1.3;

/** How far the world has lost its colour, 0 to 1: beside a broken place (missions/mend/Seal.tsx). Below 0 it is richer than itself. */
export const colourLossRef = { current: 0 };
/** And while the last fire is out, by night, for whoever is near it (night/fireViews.tsx): then it is darker too. */
export const fireLossRef = { current: 0 };
const LOSS_DESAT = 0.5, LOSS_DARK = 0.3;

/** The sun at noon in a clear sky, under a storm and over the dragon's fight. */
export const NOON_SUNS: readonly Readonly<Dir>[] = [[-55, 48, -52], [-30, 40, -50], [-50, 30, -50]];

const lerp = THREE.MathUtils.lerp;

/** The mood a danger and a storm make: the larger of the two. Night is no danger, it is an hour. */
export function moodTarget({ dangerLevel = 0, weatherBoost = 0 }: { dangerLevel?: number; weatherBoost?: number }) {
  return THREE.MathUtils.clamp(Math.max(dangerLevel, weatherBoost), 0, 2);
}

/** The cycle fraction at noon. */
const NOON = 0.25;

/** The cycle fraction of a game time. One that is no number, from a broken save, is noon: at 0, dawn, the world has no light. */
export function liveCycle(gameTime: unknown) {
  const c = typeof gameTime === 'number' && Number.isFinite(gameTime) ? cycleFraction(gameTime) : NOON;
  return lawHere() === 'night' ? neverDay(c) : c;
}
/** In the night without end (world/law.ts) noon is the blue before a dawn that does not come; from there the moon goes back over the
 *  sky till midnight and comes again, for it may neither set nor leap. */
export const neverDay = (c: number) => 0.765 + 0.175 * Math.cos((c - NOON) * 2 * Math.PI);

// What a full storm does: the sky's colours so far toward their own grey, the key light
// and the colour down by so much, and the stars gone.
const STORM_SKY_GREY = 0.4, STORM_KEY_DIM = 0.4, STORM_DESAT = 0.15;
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
// The dragon's fight, at any hour: violet from above, ember from the ground, and a hard pale-rose key that cuts the dragon out.
// Only the key's direction stays the clock's.
const OB = {
  ambient: new THREE.Color('#6A5AA8'), fog: new THREE.Color(PALETTE.obsidian.fog),
  skyTop: new THREE.Color(PALETTE.obsidian.skyTop), skyMid: new THREE.Color(PALETTE.obsidian.skyMid),
  skyHorizon: new THREE.Color(PALETTE.obsidian.skyHorizon), hemiSky: new THREE.Color('#8A74D8'),
  hemiGround: new THREE.Color('#A8482E'), sun: new THREE.Color('#FFB8A4'),
  ambientIntensity: 0.22, sunIntensity: 2.2, hemiIntensity: 0.8,
  grade: { saturation: 0.02, contrast: 0.08 }, // the dread is in the light, not in a grey wash
};

/** What the sky is this frame: `sampleMood` says what each field means. */
export interface SkyFrame {
  ambient: THREE.Color; fog: THREE.Color; skyTop: THREE.Color; skyMid: THREE.Color; skyHorizon: THREE.Color; hemiSky: THREE.Color; hemiGround: THREE.Color;
  ambientIntensity: number; hemiIntensity: number;
  keyDir: Dir; moonDir: Dir; sunDir: Dir;
  keyColor: THREE.Color; keyIntensity: number; keyIsMoon: boolean; sunColor: THREE.Color;
  grade: Grade;
  blood: number; bloodMoon: number; rim: THREE.Color; leaf: THREE.Color;
  stars: number; glowColor: THREE.Color; glowStrength: number; motes: number; daylight: number; exposure: number; aoFloor: THREE.Color;
  storm: number; afterglow: Afterglow;
}
/** A fresh SkyFrame (persistent Colors and arrays). `skyFrameRef.current` is one; `sampleMood`'s scratch is another. */
export function makeSkyFrame(): SkyFrame {
  return {
    ambient: new THREE.Color(), fog: new THREE.Color(),
    skyTop: new THREE.Color(), skyMid: new THREE.Color(), skyHorizon: new THREE.Color(),
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
    ambientIntensity: 0, hemiIntensity: 0,
    grade: { saturation: 0, contrast: 0 },
    keyDir: [0, 1, 0], keyColor: new THREE.Color(), keyIntensity: 0, keyIsMoon: false,
    moonDir: [0, -1, 0], sunDir: [0, 1, 0], sunColor: new THREE.Color(),
    blood: 0, bloodMoon: 0, rim: new THREE.Color(RIM.color), leaf: new THREE.Color(1, 1, 1),
    stars: 0, glowColor: new THREE.Color(), glowStrength: 0, motes: 0, daylight: 1, exposure: 1, aoFloor: new THREE.Color(),
    storm: 0, afterglow: makeAfterglow(),
  };
}

const _scratch = makeSkyFrame();
const _script = makeScriptFrame();
const _key = makeKeyLight();
const _noon: Dir = [0, 0, 0];
const _grey = new THREE.Color();
const _rgb: [number, number, number] = [0, 0, 0];

// Pull a colour `a` of the way toward its own luminance grey (Rec. 709).
function greyToward(c: THREE.Color, a: number) {
  if (a <= 0) return c;
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return c.lerp(_grey.setRGB(y, y, y), a);
}

/** What is left of the light on a leaf or a blade once the sun is down: what grows goes darker than what is cut, forged or alive, so that a village, a path
 *  and whoever comes at one stand out before it. */
export const LEAF_BY_NIGHT = 0.62;
/** 0 by day to 1 once the sun, whose direction is so high, is well down, or the moon stands before it. */
export const nightAt = (sunY: number) => Math.max(THREE.MathUtils.smoothstep(-sunY, -0.06, 0.14), eclipseNow.dark);
/** How dark it is where the player is: by night, for the sky's own light stays bright under this moon, and under a roof (skyLight.ts). What glows in the dark goes by it. */
export const darkNow = () => Math.max(nightAt(sunDirRef.current.y), 1 - THREE.MathUtils.smoothstep(skyLevel.value, 0.12, 0.62));

/**
 * The sky frame for a `mood` at a `cycle` fraction, written into `out` (a shared scratch when omitted: read it before the next call).
 * `keyColor`, `keyIntensity` and `keyDir` are the directional light, the moon's at night; `sunDir` and `sunColor` are the
 * sun's at every hour. The script's `exposure` is already on the lights and the sky's colours, not on the fog's. `blood`, 0 to 1
 * (bloodSky.ts), turns the whole script and lowers the moon; `bloodMoon` is how much of the red moon shows, `rim` the moonlight along
 * an edge, `leaf` the tint the woods take.
 */
export function sampleMood(mood: number, cycle = NOON, out = _scratch, blood = 0) {
  const m = THREE.MathUtils.clamp(mood, 0, 2);
  const i = Math.min(Math.floor(m), 1), a = NOON_SUNS[i], b = NOON_SUNS[i + 1];
  for (let j = 0; j < 3; j++) _noon[j] = lerp(a[j], b[j], m - i);
  const sc = sampleScript(cycle, _script, blood);
  const k = resolveKeyLight(_noon, cycle, sc, _key, blood);
  const t1 = Math.min(m, 1);
  const t2 = Math.max(0, m - 1);
  const e = sc.exposure;

  out.ambient.copy(sc.ambient.color).lerp(OB.ambient, t2);
  out.ambientIntensity = lerp(sc.ambient.intensity * e, OB.ambientIntensity, t2);
  out.hemiSky.copy(sc.hemi.sky).lerp(OB.hemiSky, t2);
  out.hemiGround.copy(sc.hemi.ground).lerp(OB.hemiGround, t2);
  // Under a closed sky the last and the first light are no brighter than the day's, nor so blue: the land stood bright teal under black cloud.
  const shut = Math.max(t1, skyWeather.storm);
  greyToward(out.hemiSky, shut * 0.55 * (1 - sc.daylight) * (1 - t2));
  out.hemiIntensity = lerp(lerp(sc.hemi.intensity * e, Math.min(sc.hemi.intensity * e, SHUT_LIGHT), shut), OB.hemiIntensity, t2);
  out.fog.copy(sc.fog.color).lerp(OB.fog, t2);
  greyToward(out.skyTop.copy(sc.sky.top).multiplyScalar(e), STORM_SKY_GREY * t1).lerp(OB.skyTop, t2);
  greyToward(out.skyMid.copy(sc.sky.mid).multiplyScalar(e), STORM_SKY_GREY * t1).lerp(OB.skyMid, t2);
  greyToward(out.skyHorizon.copy(sc.sky.horizon).multiplyScalar(e), STORM_SKY_GREY * t1).lerp(OB.skyHorizon, t2);

  out.keyColor.copy(k.keyColor).lerp(OB.sun, t2);
  out.keyIntensity = lerp(k.keyIntensity * e * (1 - STORM_KEY_DIM * t1), OB.sunIntensity * k.fade, t2);
  out.keyIsMoon = k.keyIsMoon;
  for (let j = 0; j < 3; j++) { out.keyDir[j] = k.keyDir[j]; out.sunDir[j] = k.sunDir[j]; out.moonDir[j] = k.moonDir[j]; }
  out.sunColor.copy(sc.sun.color).lerp(OB.sun, t2);
  out.glowColor.copy(sc.glow.color).lerp(OB.sun, t2);
  out.glowStrength = lerp(sc.glow.strength, 0, t2);
  redden(afterglowAt(sc.s, (1 - blood) * (1 - t1) * (1 - Math.max(skyWeather.storm, skyWeather.fog, skyWeather.dust)), out.afterglow).red, out);

  out.blood = blood;
  out.bloodMoon = blood * (1 - STORM_BLOOD_VEIL * t1) * (1 - t2);
  out.rim.copy(PALE_RIM).lerp(BLOOD_RIM, blood);
  out.leaf.copy(PLAIN_LEAF).multiplyScalar(1 - (1 - LEAF_BY_NIGHT) * nightAt(k.sunDir[1])).lerp(BLOOD_LEAF, blood);
  out.stars = sc.stars * (1 - t1);
  out.storm = t1;
  out.motes = sc.motes * (1 - t2);
  out.daylight = sc.daylight * (1 - t2);
  out.exposure = lerp(e, 1, t2);
  out.grade.saturation = lerp(sc.grade.saturation - STORM_DESAT * t1, OB.grade.saturation, t2);
  out.grade.saturation -= LOSS_DESAT * Math.min(1, colourLossRef.current + fireLossRef.current);
  out.exposure *= 1 - LOSS_DARK * Math.max(0, fireLossRef.current);
  out.grade.contrast = lerp(sc.grade.contrast, OB.grade.contrast, t2);
  out.aoFloor.fromArray(aoFloorColor(out.ambient.toArray(_rgb) as typeof _rgb, _rgb));

  return out;
}

/** The one frame everybody reads. It starts as noon, so nothing reads zeros before Atmosphere's first. */
export const skyFrameRef = { current: sampleMood(0, NOON, makeSkyFrame()) };
