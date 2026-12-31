// feedbackGrammar.ts: what a mob's edge says this frame. A windup heats the rim toward DANGER over the ramp
// squared, and the body keeps its own shading, so the threat reads from the edge at any distance, hour and tier. MobModel
// writes what mobLook returns into its materials.
import * as THREE from 'three';
import { windupRamp, WINDUP_MS } from '../game/attackTelegraph.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { spellSlowFactor } from '../game/freeze.ts';
import { lightOf } from '../game/growing.ts';
import { mayLightHere } from '../net/gentle.ts';
import { REAL_RIM, RIM } from './characterStyle.ts';
import { skyFrameRef } from './mood.ts';
import { isBloodRank } from '../game/eliteRank.ts';
import { me } from '../net/players.ts';
import type { Point } from '../types/place.ts';
import type { Mob } from '../ecs/entity.ts';
import type { RimUniforms } from './characterStyle.ts';

/** The danger colour an edge heats to. Unlit, it reaches the screen as about sRGB (0.95, 0.25, 0.13) through the
 *  Neutral tone map: danger red, and under the bloom threshold, so a mob's eyes stay its only glow. */
export const DANGER = '#ff3a00';
/** The danger colour under a red moon, where every edge is already red: past red, toward the white of a forge. */
const DANGER_ON_RED = '#ffa23a';
/** The colour of cold, which an edge takes the more the slower ice has made it. */
const CHILL = '#7fd4ff';
// The contact sequence. FLASH holds while the stamp is younger than FLASH_MS OR fewer than MIN_FLASH_FRAMES have been
// drawn, so a slow frame still shows one; SQUASH then holds for SQUASH_MS AND at least MIN_SQUASH_FRAMES, so it lasts
// about 50 ms at 120 Hz and at 30 fps alike (a frame count would last 25 ms on one and 100 ms on the other).
export const FLASH_MS = 70;
/** How far toward white it goes: a glint on the lit side. All the way, a body that burns turns to paper at every tick. */
export const FLASH_SHARE = 0.3;
const MIN_FLASH_FRAMES = 1;
/** A body's half, by which it whitens the view or, far off, does not. */
const BODY_M = 1;
export const SQUASH_MS = 50;
export const MIN_SQUASH_FRAMES = 2;
const SQUASH_AMPS = [1, 0.6, 0.25] as const; // the squash curve's knots at a third and two thirds of its window, 0 at its end
const HOT = new THREE.Color(DANGER);
const HOT_ON_RED = new THREE.Color(DANGER_ON_RED);
// The rim is added at RIM.strength, so a colour that must out-shine a red night carries its own gain, in linear light.
const hotGain = (red: number) => 1 + 3 * red;
/** A blood monster's own edge (game/eliteRank.ts): crimson light that never leaves it, brighter than the moon's. */
const BLOOD_REST = new THREE.Color('#ff1626').multiplyScalar(2.4);
// Held to the very edge, so the body inside it keeps its own bands; a windup under a red moon spreads inward from it.
const BLOOD_EDGE_POWER = 4;
const HOT_EDGE_POWER = 1.8;
const LIGHT_GAIN = 4, LIGHT_POWER = 0.55, _light = new THREE.Color();
const COLD = new THREE.Color(CHILL), COLD_RIM = COLD.clone().multiplyScalar(2); // the rim at rest is pale blue already: cold is brighter too
const _hot = new THREE.Color();

/** A mob's own record of its last contact: which hit, when the squash began, and how many frames of each it has shown. */
export interface Contact { stamp?: number; squashStart?: number; flashFrames?: number; squashFrames?: number }
type Phase = 'flash' | 'squash' | 'rest';

/** One mob's contact sequence for this frame. `seq` is the mob's own record ({} at mount),
 *  advanced here; a new `lastHit` stamp restarts FLASH, or SQUASH alone where the second has no room for more light: a crowd struck out of
 *  step would flicker white. */
export function hitSequence(seq: Contact, now: number, lastHit: number | undefined, at: Point = me()): Phase {
  if (lastHit && lastHit !== seq.stamp) {
    // A stamp first seen a second after it was struck (a mob drawn after the hit) is spent, not replayed.
    const spent = now - lastHit > 1000;
    seq.stamp = lastHit;
    seq.flashFrames = seq.squashFrames = spent ? MIN_SQUASH_FRAMES : 0;
    seq.squashStart = spent ? lastHit : mayLightHere('glint', at, BODY_M, now) ? 0 : now;
  }
  if (!seq.stamp) return 'rest';
  if (!seq.squashStart) {
    const shown = seq.flashFrames ?? 0;
    if (now - seq.stamp < FLASH_MS || shown < MIN_FLASH_FRAMES) { seq.flashFrames = shown + 1; return 'flash'; }
    seq.squashStart = now;
  }
  const shown = seq.squashFrames ?? 0;
  if (now - seq.squashStart < SQUASH_MS || shown < MIN_SQUASH_FRAMES) { seq.squashFrames = shown + 1; return 'squash'; }
  return 'rest';
}

/** The squash's amplitude at `now`: the SQUASH_AMPS curve across SQUASH_MS from the squash's start, 0 after it. */
export function squashAmp(seq: Pick<Contact, 'squashStart'>, now: number) {
  const k = ((now - (seq.squashStart ?? NaN)) / SQUASH_MS) * 3;
  if (!(k >= 0) || k >= 3) return 0;
  const i = Math.floor(k);
  const from = SQUASH_AMPS[i] ?? 0;
  return from + ((SQUASH_AMPS[i + 1] ?? 0) - from) * (k - i);
}

/** What a mob's edge and body say this frame. */
export interface MobLook {
  phase: Phase; telegraph: number; flash: number; squash: number; chill: number; blood: boolean; red: number; /** How much of the whole body is light, 0 to 1 (game/growing.ts). */ light: number;
  rim: THREE.Color;
}
type Seen = Partial<Pick<Mob, 'position'>> & Pick<Mob, 'lastHit' | 'heldUntil' | 'dyingUntil' | 'windupUntil' | 'windupMs' | 'elite' | 'staggerUntil' | 'spellSlowUntil' | 'spellSlowMult' | 'change'>;

/**
 * The look this frame, into `out`: contact beats a stagger, which beats a telegraph, which beats rest. `now` is the wall's clock,
 * which hits are stamped on, `wnow` the world's, for windups; `juice` the feedback dial, `seq` the mob's contact record. At rest
 * the rim is the hour's own light, or a blood monster's crimson (`blood`); the redder the edges around it (`red`), the further past
 * red a windup burns. `chill` is how far ice has slowed it.
 */
export function mobLook<L extends MobLook>(entity: Seen, now: number, wnow: number, juice: number, seq: Contact, out: L): L {
  // A blow of the player's own blade is told by the body it bends and holds (fight/bend.ts), and needs no edge.
  out.phase = (entity.heldUntil ?? 0) > entity.lastHit ? 'rest' : hitSequence(seq, now, entity.lastHit, entity.position);
  const flash = out.phase === 'flash';
  // A dying mob threatens nothing: one killed mid-windup keeps its windupUntil, and its edge would stay hot through the
  // dissolve.
  const { windupUntil = 0 } = entity;
  const live = !flash && !entity.dyingUntil && !isStaggered(entity, wnow) && windupUntil > wnow;
  const r = live ? windupRamp(wnow, windupUntil, entity.windupMs || WINDUP_MS) : 0;
  out.telegraph = r * r;
  out.flash = flash ? juice * FLASH_SHARE : 0;
  out.squash = out.phase === 'squash' ? squashAmp(seq, now) * juice : 0;
  // At a third of its pace the edge is most of the way to ice, held still it is all ice.
  out.chill = entity.dyingUntil ? 0 : Math.min(1, 1.3 * (1 - spellSlowFactor(entity, wnow)));
  const sky = skyFrameRef.current;
  const blood = out.blood = isBloodRank(entity.elite);
  const red = out.red = blood ? 1 : sky.blood;
  _hot.copy(HOT).lerp(HOT_ON_RED, red);
  _hot.multiplyScalar(hotGain(red));
  out.rim.copy(blood ? BLOOD_REST : sky.rim).lerp(COLD_RIM, out.chill).lerp(_hot, out.telegraph);
  out.light = entity.change ? lightOf(entity.change, wnow) : 0;
  if (out.light) out.rim.lerp(_light.set(entity.change!.colour).multiplyScalar(LIGHT_GAIN), out.light);
  return out;
}

/** The light of a change on a body that nothing else writes a look on (pets/HoundBody.tsx): `light` 0 leaves it as it was made. */
export function wearLight(m: THREE.Material, colour: string, light: number) {
  if (!m.userData?.rim) return;
  const { uRimColor, uRimPower, uRimStrength } = m.userData.rim as RimUniforms;
  uRimColor.value.set(REAL_RIM.color).lerp(_light.set(colour).multiplyScalar(LIGHT_GAIN), light);
  uRimPower.value = REAL_RIM.power + (LIGHT_POWER - REAL_RIM.power) * light;
  uRimStrength.value = REAL_RIM.strength + (1 - REAL_RIM.strength) * light;
}

/** Write a look into one of a mob's materials: a rim material takes the rim's
 *  colour and the flash; anything else (the eyes, the cover aura) is left alone. Never the colour or the emissive, so
 *  every part keeps its authored tone and an authored glow. */
export function applyMobLook(m: THREE.Material, look: MobLook) {
  if (m.userData?.rim) {
    const { uRimColor, uRimPower, uRimStrength, uFlash } = m.userData.rim as RimUniforms;
    const told = m.userData.told as [rest: number, told: number] | undefined; // a body with no hull says a coming blow, and the cold, with its edge alone
    uRimColor.value.copy(look.rim);
    uFlash.value = look.flash;
    const narrow = look.blood ? BLOOD_EDGE_POWER : told ? REAL_RIM.power : RIM.power;
    uRimPower.value = narrow + (HOT_EDGE_POWER - narrow) * look.telegraph * look.red;
    if (look.light) uRimPower.value += (LIGHT_POWER - uRimPower.value) * look.light; // an edge as wide as the body, and brightest where it turns away
    if (told) {
      let rest = look.blood ? REAL_RIM.blood : told[0];
      rest += (told[1] - rest) * look.chill * 0.5;
      uRimStrength.value = rest + (told[1] / hotGain(look.red) - rest) * look.telegraph;
      uRimStrength.value += (1 - uRimStrength.value) * look.light;
    }
  }
}
