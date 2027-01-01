// Friends.tsx — the friends in this world, as this player sees them.
//
// The game is first person, so it had no body for a player. What a friend is made of is heroBody.tsx; here is how they
// move (stepMotion, a pose of fifteen joints worked out from their record), what stands over their head, and their emotes.
//
// React renders on a join or a leave (`version`) and never for a frame: every moving value is read off the friend's
// record, which the session (net/) moves in place, inside one useFrame a friend.
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';
import { PaintedTexture } from '../../render/paintedTexture.ts';
import { pictureAsked } from '../../render/snapshot.ts';
import { titleViewOn } from '../../render/titleView.ts';
import { BEASTS, ELEMENT_COLOR, FEET_OFFSET, formLift, isBeast, type Element } from '../../render/beastForms.ts';
import { BeastBody, type BeastRead } from '../../render/BeastBody.tsx';
import { letGo, madeAgain, RISES_SEC, tintOf } from '../../render/changeFire.ts';
import { embers } from '../../render/burnAway.ts';
import { bornLight, morphEntrance } from '../../game/beastMorph.ts';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { BASE_CAPSULE } from '../../game/beasts.ts';
import { CONTROLLER_OFFSET } from '../../game/kinematicMove.ts';
import { MAGIC, UI } from '../../theme/tokens.js';
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { worldHears } from '../company.ts';
import { colourHex, whoText } from '../names.ts';
import { BREATH_MS, deckOf, type Friend as Known } from '../play.ts';
import { lanternLit } from '../../render/lantern.ts';
import { BONES, HeroBody, HIP_M, makeHero, SHIN_M, stepLoose, THIGH_M, useHero } from '../../render/heroBody.tsx';
import type { Style } from '../../game/weapons.ts';
import { HEROES } from '../../game/heroes.ts';
import { MARK_EVERY } from '../../game/dark.ts';
import { inStyle } from '../../game/armour.ts';
import { lookTold, stepOf, swatchOf } from '../../game/looks.ts';
import { realDelta, worldDelta } from '../../game/worldClock.ts';
import { heroMoves, styleOf, teachDances } from '../../motion/heroMoves.ts';
import { danceOf, dances, isDancing, rests } from '../../game/dances.ts';
import { groundAt } from '../../motion/ground.ts';
import { isSwimming } from '../../game/swim.ts';
import { openWaterFace } from '../../world/openWater.ts';
import { seaFaceAt } from '../../world/seaFace.ts';
import { FriendLife } from './friendLife.ts';
import { FriendTread } from './friendTread.ts';
import { bodyYaw } from '../carry.ts';
import { makeCarried, stepCarried, wyrmOf } from './carried.ts';
import { FriendWays } from './FriendWays.tsx';
import { FriendFight } from '../../fight/friendFight.ts';
import { grip } from '../../fight/fightView.ts';
import { fightEffects } from '../../fight/effects.ts';
import { askAgain } from '../../utils/askAgain.ts';
import { holdsBack } from '../../fight/holding.ts';
import { kitOf } from '../../fight/heroKit.ts';
import { weaponMoves } from '../../game/weapons.ts';
import type { FriendRod } from '../../fishing/friendRod.ts';
import { FriendKite } from '../../travel/FriendKite.tsx';
import { TALL } from '../../powers/form.ts';
import { theirs } from '../../powers/mirror.ts';
import { axeAway } from '../../arms/armsWorld.ts';
import { WornDragon, type Flown } from '../../powers/fx/WornDragon.tsx';
import { ASLEEP_ICON, EMOTES, EMOTE_MS, envelope, gesture, type EmoteKind, type Picture } from './emotes.ts';

/** The eye over the soles, m: a friend's record carries the eye. */
export const EYE_OVER_FEET_M = EYE_HEIGHT_M + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + CONTROLLER_OFFSET;

const { PI, abs, cos, exp, hypot, max, min, sin, atan2, floor } = Math;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t: number) => { const v = clamp01(t); return v * v * (3 - 2 * v); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** `v` where it is a finite number, else `d`: a record field a friend's browser never sent must not become NaN. */
const num = (v: unknown, d = 0) => (Number.isFinite(v) ? v as number : d);
const wrap = (a: number) => a - 2 * PI * floor((a + PI) / (2 * PI));

const B = BONES;

/** Where a form's feet stand over a friend's own: their record carries the eye, and each form's capsule rests it differently. */
const beastLift = (el: Element) => formLift(el) + FEET_OFFSET + EYE_OVER_FEET_M - EYE_HEIGHT_M;

// ---------------------------------------------------------------------------------------------------------------------
// The motion.

const CAST_S = 0.5;
const HURT_S = 0.35;
const FALL_S = 0.6;
const SINK_FROM_S = 1.8;
const SINK_S = 0.9;

/** How far one full stride (two steps) carries the body at `speed` m/s: longer and quicker together, as a child runs. */
export const strideLength = (speed: number) => 1.1 + 0.26 * speed;

/** A friend's motion between frames. */
export function makeMotion() {
  return {
    seen: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0,
    phase: 0, back: 1, course: 0, // where in the stride, which way it runs, and the hips' turn toward the way they go
    move: 0, air: 0, glide: 0, away: 0, land: 0, helm: 0, inAir: false,
    downAt: 0, down: 0, mark: 0, sunk: 0,
    cast: 0, glow: 0, flash: 0, breath: 0,
    pose: new Float32Array(Object.keys(B).length * 3), hipX: 0, hipY: 0, hipZ: 0,
  };
}
type Motion = ReturnType<typeof makeMotion>;
/** A friend, and where they stand on the ship, whether they have her wheel and how far it is over. */
type Aboard = Known & { steers?: boolean; rudder?: number };

let P: Float32Array; // the pose being laid down; the functions below run one friend at a time
function put(b: number, x: number, y: number, z: number) { const i = b * 3; P[i] = x; P[i + 1] = y; P[i + 2] = z; }
function mix(b: number, x: number, y: number, z: number, w: number) {
  if (w <= 0) return;
  const i = b * 3;
  P[i] += (x - P[i]) * w; P[i + 1] += (y - P[i + 1]) * w; P[i + 2] += (z - P[i + 2]) * w;
}
function add(b: number, x: number, y: number, z: number) { const i = b * 3; P[i] += x; P[i + 1] += y; P[i + 2] += z; }

/** How far under the hip the sole hangs with the thigh at `a` and the knee bent `k`. */
const reach = (a: number, k: number) => THIGH_M * cos(a) + SHIN_M * cos(a + k);

/** Seconds since the stamp `at` (performance.now ms), or Infinity where there is none. */
const since = (at: number, now: number) => (at > 0 ? (now - at) / 1000 : Infinity);

/**
 * One frame of a friend's motion: reads the record `f`, writes `m.pose` (each bone's x, y, z turn) and the values the
 * drawing reads. `dt` is the frame, s, and `now` performance.now(). Speed comes from how far the record moved, so the
 * feet keep pace with the ground whatever the network did. Allocates nothing.
 */
export function stepMotion(m: Motion, f: Aboard, dt: number, now: number) {
  P = m.pose;
  const x = num(f.x), y = num(f.y), z = num(f.z), yaw = num(f.yaw), pitch = num(f.pitch);
  if (dt > 0) {
    const jump = !m.seen || hypot(x - m.x, y - m.y, z - m.z) > 6; // a respawn or a first sight is not a run
    const k = m.seen && !jump ? 1 - exp(-dt * 14) : 1;
    m.vx += ((jump ? 0 : (x - m.x) / dt) - m.vx) * k;
    m.vy += ((jump ? 0 : (y - m.y) / dt) - m.vy) * k;
    m.vz += ((jump ? 0 : (z - m.z) / dt) - m.vz) * k;
    m.x = x; m.y = y; m.z = z; m.seen = true;
  }
  const speed = m.speed = hypot(m.vx, m.vz);
  const alive = f.alive !== false;
  const soften = (rate: number) => 1 - exp(-dt * rate);
  m.breath += dt;
  const t = m.breath;

  // Which way the ground goes under the body: ahead is +Z in its own space, its left +X.
  const s = sin(yaw), c = cos(yaw);
  const ahead = -m.vx * s - m.vz * c, left = -m.vx * c + m.vz * s;
  const moving = speed > 0.25 && alive;
  if (moving) {
    let course = atan2(left, ahead);
    m.back = abs(course) > 1.75 ? -1 : 1;
    if (m.back < 0) course = wrap(course + PI);
    m.course += (course - m.course) * soften(12);
  } else m.course -= m.course * soften(8);
  m.move += ((moving ? 1 : 0) - m.move) * soften(11);
  const stride = strideLength(speed);
  m.phase = (m.phase + m.back * (speed / stride) * dt * 2 * PI) % (2 * PI);
  const grounded = f.grounded !== false;
  m.air += ((grounded ? 0 : 1) - m.air) * soften(grounded ? 16 : 10);
  m.glide += ((f.gliding === true && alive ? 1 : 0) - m.glide) * soften(9);
  if (m.inAir && grounded) m.land = 1;
  m.inAir = !grounded;
  m.land = max(0, m.land - dt * 5);
  m.away += ((f.away === true && alive && !moving ? 1 : 0) - m.away) * soften(6);

  // --- Standing: a breath, a slow look about, the sword held low and ready.
  const breath = sin(t * 2.2);
  put(B.hips, 0, 0.04 * sin(t * 0.7), 0);
  put(B.spine, 0.02 + 0.018 * breath, 0, 0);
  put(B.head, -0.02 * breath, 0.1 * sin(t * 0.53) * (1 - m.move), 0.03 * sin(t * 0.8));
  put(B.armL, 0.03 * breath, 0, 0.14 + 0.02 * breath);
  put(B.foreL, -0.3, 0, 0);
  put(B.armR, -0.1 + 0.03 * breath, 0, -0.2 - 0.02 * breath);
  put(B.foreR, -0.55, 0, 0);
  put(B.handR, 0.25, 0, 0);
  put(B.legL, -0.03, 0.12, 0.05);
  put(B.shinL, 0.05, 0, 0);
  put(B.legR, 0.05, -0.12, -0.05);
  put(B.shinR, 0.05, 0, 0);
  put(B.cape, 0.1 + 0.02 * sin(t * 1.7), 0, 0.012 * sin(t * 1.1));
  put(B.hem, 0.05 + 0.03 * sin(t * 1.7 - 0.8), 0, 0);
  put(B.cap, 0.04 * sin(t * 1.4), 0.06 * sin(t * 0.9), 0);
  m.hipX = 0; m.hipY = HIP_M - 0.008 * (1 - breath); m.hipZ = 0;

  // --- Walking and running. The thigh's swing is the one whose sole, passing under the hip, moves back exactly as fast
  // as the ground: swing = stride / (2 pi leg). The knee folds as the leg comes through.
  if (m.move > 0.001) {
    const w = m.move;
    const run = ease((speed - 2.5) / 6);
    const swing = min(1.05, stride / (2 * PI * (THIGH_M + SHIN_M)));
    const a = sin(m.phase), da = cos(m.phase); // da > 0: the left leg is coming through
    const thighL = -swing * a, thighR = swing * a;
    const fold = lerp(1.0, 1.75, run), give = lerp(0.04, 0.12, run);
    const kneeL = give + fold * max(0, da), kneeR = give + fold * max(0, -da);
    const lift = 0.35 * run; // a runner's knees come up in front more than they trail behind
    mix(B.legL, thighL - lift * max(0, da), 0, 0, w);
    mix(B.shinL, kneeL, 0, 0, w);
    mix(B.legR, thighR - lift * max(0, -da), 0, 0, w);
    mix(B.shinR, kneeR, 0, 0, w);
    const planted = max(reach(thighL, kneeL), reach(thighR, kneeR));
    const flight = THIGH_M + SHIN_M - 0.03 + 0.1 * a * a;
    m.hipY = lerp(m.hipY, lerp(planted, flight, run), w);
    const arm = lerp(0.45, 1.05, run);
    const lean = lerp(0.04, 0.34, run) * m.back;
    mix(B.hips, 0, m.course + 0.1 * a, 0.04 * da * run, w);
    mix(B.spine, lean, -m.course * 0.85 - 0.26 * a, 0, w);
    mix(B.head, -lean * 0.75, 0.16 * a - m.course * 0.15, 0, w);
    mix(B.armL, arm * a + 0.1 * run, 0, 0.16 + 0.1 * run, w);
    mix(B.foreL, lerp(-0.35, -1.5, run), 0, 0, w);
    // The sword arm swings less, and the wrist keeps the blade ahead and off the ground.
    mix(B.armR, lerp(-arm * a, 0.3 - 0.55 * a, run), 0, -0.22 - 0.2 * run, w);
    mix(B.foreR, lerp(-0.5, -1.25, run), 0, 0, w);
    mix(B.handR, lerp(0.25, 0.5, run), 0, 0, w);
    const wind = ease(speed / 12);
    const flap = sin(t * lerp(6, 15, wind));
    mix(B.cape, (0.2 + 0.6 * wind) * max(0, m.back) + 0.06 * flap, 0, 0.05 * a, w);
    mix(B.hem, 0.12 + 0.28 * wind + 0.12 * wind * sin(t * 15 - 1.1), 0, 0, w);
    mix(B.cap, 0.5 * wind + 0.1 * flap * wind, -0.15 * a, 0, w);
  }

  // --- In the air: a tucked leap going up, arms and cape out coming down.
  if (m.air > 0.01) {
    const w = m.air, fall = ease(0.5 - m.vy / 12);
    mix(B.legL, lerp(-1.15, -0.55, fall), 0, 0.05, w);
    mix(B.shinL, lerp(1.5, 0.75, fall), 0, 0, w);
    mix(B.legR, lerp(0.35, 0.15, fall), 0, -0.08, w);
    mix(B.shinR, lerp(0.7, 0.95, fall), 0, 0, w);
    mix(B.armL, -0.3, 0, lerp(0.7, 1.75, fall), w);
    mix(B.foreL, -0.5, 0, 0, w);
    mix(B.armR, -0.2, 0, -lerp(0.6, 1.5, fall), w);
    mix(B.foreR, -0.4, 0, 0, w);
    mix(B.spine, lerp(0.05, 0.2, fall), -m.course * 0.6, 0, w);
    mix(B.cape, lerp(0.35, 1.7, fall) + 0.1 * sin(t * 13), 0, 0, w);
    mix(B.hem, lerp(0.1, 0.55, fall) + 0.12 * sin(t * 13 - 1), 0, 0, w);
    mix(B.cap, lerp(-0.2, 0.9, fall), 0, 0, w);
    m.hipY = lerp(m.hipY, HIP_M, w);
  } else if (m.land > 0) {
    const w = m.land * (1 - m.move * 0.7);
    add(B.legL, -0.55 * w, 0, 0); add(B.shinL, 1.05 * w, 0, 0);
    add(B.legR, -0.55 * w, 0, 0); add(B.shinR, 1.05 * w, 0, 0);
    add(B.spine, 0.3 * w, 0, 0);
    m.hipY -= 0.13 * w;
  }

  // --- Under a kite: both hands up on its cords, the body slung forward, the legs trailing.
  if (m.glide > 0.01) {
    const w = m.glide, sway = sin(t * 1.9), fast = min(1, speed / 26);
    mix(B.hips, 0.35 + 0.35 * fast, 0, 0.05 * sway, w);
    mix(B.spine, 0.1, 0, 0, w);
    mix(B.head, -0.35 - 0.3 * fast, 0, 0, w);
    mix(B.armL, -2.95 - 0.3 * fast, 0, 0.3, w); mix(B.foreL, -0.12, 0, 0, w);
    mix(B.armR, -2.95 - 0.3 * fast, 0, -0.3, w); mix(B.foreR, -0.12, 0, 0, w); mix(B.handR, 0.9, 0, 0, w);
    mix(B.legL, 0.3 + 0.08 * sway, 0.05, 0.06, w); mix(B.shinL, 0.35, 0, 0, w);
    mix(B.legR, 0.12 - 0.08 * sway, -0.05, -0.06, w); mix(B.shinR, 0.6, 0, 0, w);
    mix(B.cape, 0.9 + 0.1 * sin(t * 11), 0, 0, w); mix(B.hem, 0.5 + 0.2 * sin(t * 13 - 1), 0, 0, w); mix(B.cap, 0.6, 0, 0, w);
  }

  // --- At the ship's wheel: feet apart, a hand each side of the rim, climbing and dropping as it goes over.
  m.helm += ((f.steers === true && alive ? 1 : 0) - m.helm) * soften(9);
  if (m.helm > 0.01) {
    const w = m.helm, over = num(f.rudder), sway = 0.03 * sin(t * 1.3);
    mix(B.hips, 0.04, 0, -over * 0.1, w);
    mix(B.spine, 0.16, -over * 0.2, -over * 0.12 + sway, w);
    mix(B.armL, -1.35 - over * 0.38, 0.12, 0.1, w); mix(B.foreL, -0.35 - abs(over) * 0.25, 0, 0, w);
    mix(B.armR, -1.35 + over * 0.38, -0.12, -0.1, w); mix(B.foreR, -0.35 - abs(over) * 0.25, 0, 0, w); mix(B.handR, 0, 0, 0, w);
    mix(B.legL, -0.14, 0, 0.16, w); mix(B.shinL, 0.2, 0, 0, w); mix(B.legR, 0.1, 0, -0.16, w); mix(B.shinR, 0.12, 0, 0, w);
    mix(B.cape, 0.5 + 0.1 * sin(t * 9), 0, 0, w); mix(B.hem, 0.35 + 0.12 * sin(t * 9 - 1), 0, 0, w); mix(B.cap, -0.25, 0, 0.08 * sin(t * 6), w);
  }

  // The head follows the look, the chest a little behind it.
  add(B.head, -pitch * 0.62, 0, 0);
  add(B.spine, -pitch * 0.18, 0, 0);

  // --- Away: sat on the ground, chin on the chest.
  if (m.away > 0.01) {
    const w = ease(m.away), nod = 0.05 * sin(t * 1.3);
    mix(B.hips, -0.12, 0, 0, w);
    mix(B.spine, 0.26 + nod, 0, 0.05, w);
    mix(B.head, 0.3 + nod, 0.12, 0.14, w);
    mix(B.legL, -1.62, 0.3, 0.1, w); mix(B.shinL, 0.75, 0, 0, w);
    mix(B.legR, -1.5, -0.34, -0.1, w); mix(B.shinR, 0.45, 0, 0, w);
    mix(B.armL, -0.75, 0, 0.12, w); mix(B.foreL, -0.35, 0, 0, w);
    mix(B.armR, -0.5, 0, -0.4, w); mix(B.foreR, -0.2, 0, 0, w); mix(B.handR, 0.5, 0.5, 0, w);
    mix(B.cape, 0.45, 0, 0, w); mix(B.hem, 1.0, 0, 0, w);
    m.hipY = lerp(m.hipY, 0.17, w);
  }

  let hop = 0;
  const emote = f.emote;
  if (alive && emote) {
    const at = since(emote.at, now);
    if (at >= 0 && at * 1000 < EMOTE_MS) hop = gesture(emote.kind as EmoteKind, at, B, mix); // a kind a newer page has moves nothing here
  }

  // --- The off hand throws the spell: drawn back, thrust at what they look at, held.
  m.cast = 0;
  const castT = since(f.castAt, now);
  if (alive && castT >= 0 && castT < CAST_S) {
    const w = envelope(castT, 0.06, 0.2, CAST_S);
    const push = ease(castT / 0.13);
    mix(B.armL, -1.5 - pitch * 0.8, lerp(0.5, 0.3, push), 0, w); // yawed back by what the chest turns, so the hand points ahead
    mix(B.foreL, lerp(-1.6, -0.08, push), 0, 0, w);
    mix(B.spine, 0.12, lerp(0.35, -0.38, push), 0, w);
    mix(B.armR, 0.45, 0, -0.5, w);
    m.cast = w;
  }
  // Its light comes up with it where there was room for one more (net/gentle.ts).
  const litT = since(f.litAt, now);
  m.glow = alive && litT < CAST_S ? envelope(litT, 0.06, 0.2, CAST_S) : 0;

  // --- Struck: the body jolts back and whitens on its lit side, as a mob does.
  m.flash = 0;
  const hurtT = since(f.hurtAt, now);
  if (alive && hurtT >= 0 && hurtT < HURT_S) {
    const w = envelope(hurtT, 0.04, 0.26, HURT_S);
    add(B.spine, -0.5 * w, 0.25 * w, 0.1 * w);
    add(B.head, 0.4 * w, -0.2 * w, 0.2 * w);
    add(B.armL, -0.5 * w, 0, 0.7 * w);
    add(B.armR, -0.3 * w, 0, -0.5 * w);
    m.hipZ -= 0.12 * w;
  }
  if (alive) m.flash = 0.75 * (1 - ease(since(f.whiteAt, now) / 0.16));

  // --- Down: over on the back, and a soft marker over them until they rise. Where nobody can help them up (net/lift.ts) only that stays.
  if (!alive) {
    if (!m.downAt) m.downAt = now;
    const down = since(m.downAt, now);
    m.down = clamp01(down / FALL_S);
    m.mark = ease((down - SINK_FROM_S) / SINK_S);
    m.sunk = worldHears('coop.lift') ? 0 : m.mark;
  } else {
    m.downAt = 0;
    m.down = max(0, m.down - dt * 4);
    m.mark = max(0, m.mark - dt * 4);
    m.sunk = max(0, m.sunk - dt * 4);
  }
  if (m.down > 0) {
    const w = m.down * m.down, settle = 0.06 * sin(PI * clamp01((m.down - 0.75) * 4));
    mix(B.hips, -PI / 2 + settle, 0, 0, w);
    mix(B.spine, 0.06, 0, 0, w); mix(B.head, 0.1, 0.45, 0, w);
    mix(B.armL, 0, 0, 1.1, w); mix(B.foreL, -0.2, 0, 0, w);
    mix(B.armR, 0, 0, -1.25, w); mix(B.foreR, -0.1, 0, 0, w); mix(B.handR, 0, 0.4, 0, w);
    mix(B.legL, -0.05, 0, 0.16, w); mix(B.shinL, 0.05, 0, 0, w);
    mix(B.legR, -0.55, 0, -0.12, w); mix(B.shinR, 1.0, 0, 0, w);
    mix(B.cape, 0.02, 0, 0, w); mix(B.hem, 0.02, 0, 0, w); mix(B.cap, -0.2, 0, 0, w);
    m.hipY = lerp(m.hipY, 0.27, w);
    m.hipY -= 0.75 * m.sunk;
  }
  m.hipY += hop;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
// What stands over the head, and the light effects. All of it is unlit quads on a few shared canvases.

const FAR_FROM_M = 34, FAR_AT_M = 42; // the tag hands over to the marker between these
const MARKER_REACH_M = 60; // the marker is drawn no further off than this, at the size of its true distance
const DRAW_BODY_M = 170, FIRE_SEEN_M = 70;
const UP = { x: 0, y: 1, z: 0 };
const FEET_M = 30; // nearer than this their feet stand on the ground's own slope
const DETAIL_M = 16, LOOSE_M = 24; // past the first the far copy is drawn, past the second hair and cloth hold still

function canvasTexture<Args extends unknown[]>(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, ...args: Args) => void) {
  const map = new PaintedTexture(width, height), { ctx } = map;
  const redraw = (...args: Args) => {
    if (!ctx) return; // no 2D canvas (a test's DOM): the quad stays blank
    ctx.clearRect(0, 0, width, height);
    draw(ctx, ...args);
    map.take();
  };
  return { map, redraw };
}

const INK = UI.color.ink;
const TAG_W = 512, TAG_H = 144;
const TAG_M = 1.75; // the tag's width at the head, m
const BAR = { x: 106, y: 98, w: 300, h: 26 }; // canvas px, inside the ink

function drawTag(ctx: CanvasRenderingContext2D, name: string, level: number, colour: string) {
  let size = 62;
  const font = (px: number) => `${px}px ${UI.type.family.display}`;
  const room = TAG_W - 40;
  ctx.font = font(size);
  const wide = ctx.measureText(name).width;
  if (wide > room) { size = floor(size * room / wide); ctx.font = font(size); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.lineWidth = 15; ctx.strokeStyle = INK; ctx.strokeText(name, TAG_W / 2, 66);
  ctx.fillStyle = '#FFF9EC'; ctx.fillText(name, TAG_W / 2, 66);
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.roundRect(BAR.x - 9, BAR.y - 9, BAR.w + 18, BAR.h + 18, 18); ctx.fill();
  ctx.fillStyle = UI.color.slot; ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
  // The level, on a gem of the friend's colour at the bar's head.
  const cx = BAR.x - 12, cy = BAR.y + BAR.h / 2;
  const gem = (r: number, fill: string) => {
    ctx.fillStyle = fill; ctx.beginPath();
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
  };
  gem(38, INK); gem(29, colour);
  if (level > 0) {
    ctx.font = font(level > 99 ? 20 : 27);
    ctx.lineWidth = 7; ctx.strokeText(String(level), cx, cy + 9);
    ctx.fillStyle = '#FFF9EC'; ctx.fillText(String(level), cx, cy + 9);
  }
}

function drawIcon(ctx: CanvasRenderingContext2D, parts: Picture, bubble: boolean) {
  if (bubble) {
    const plate = (inset: number, fill: string) => {
      ctx.fillStyle = fill; ctx.beginPath();
      ctx.roundRect(8 + inset, 8 + inset, 144 - inset * 2, 128 - inset * 2, 36 - inset); ctx.fill();
      ctx.beginPath(); ctx.moveTo(58 + inset, 128 - inset); ctx.lineTo(80, 156 - inset * 1.6); ctx.lineTo(102 - inset, 128 - inset); ctx.fill();
    };
    plate(0, INK); plate(8, '#FFF6E2');
    ctx.translate(35, 27); ctx.scale(1.4, 1.4);
  } else ctx.scale(2.5, 2.5);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pass = (grow: number, ink: string | null) => {
    for (const { d, c, w } of parts) {
      const path = new Path2D(d);
      ctx.strokeStyle = ink || c; ctx.fillStyle = ink || c;
      if (w || grow) { ctx.lineWidth = (w || 0) + grow; ctx.stroke(path); }
      if (!w) ctx.fill(path);
    }
  };
  if (!bubble) pass(5, INK);
  pass(0, null);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

let shared: {
  icons: Record<string, THREE.Texture>; asleep: THREE.Texture; glow: THREE.Texture; marker: THREE.Texture;
  quad: THREE.BufferGeometry; fill: THREE.BufferGeometry;
} | null = null;
/** The pictures, geometry and light every friend shares, made with the first friend and kept. */
function sharedParts() {
  if (shared) return shared;
  const picture = (parts: Picture, bubble: boolean) => { const c = canvasTexture(160, 160, drawIcon); c.redraw(parts, bubble); return c.map; };
  const icons = Object.fromEntries(Object.entries(EMOTES).map(([kind, e]) => [kind, picture(e.icon, true)]));
  const glow = canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  });
  glow.redraw();
  const marker = canvasTexture(96, 128, (ctx) => {
    // A white gem over a chevron, tinted by the material; the ink stays ink.
    const gem = (r: number, fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(48, 46 - r); ctx.lineTo(48 + r * 0.86, 46); ctx.lineTo(48, 46 + r); ctx.lineTo(48 - r * 0.86, 46); ctx.closePath(); ctx.fill(); };
    gem(45, INK); gem(31, '#FFFFFF');
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, c] of [[24, INK], [10, '#FFFFFF']] as const) {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(26, 96); ctx.lineTo(48, 114); ctx.lineTo(70, 96); ctx.stroke();
    }
  });
  marker.redraw();
  const quad = new THREE.PlaneGeometry(1, 1);
  const fill = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0); // grows from its left edge
  shared = { icons, asleep: picture(ASLEEP_ICON, false), glow: glow.map, marker: marker.map, quad, fill };
  return shared;
}

const SPELL: Readonly<Record<string, string>> = { fireball: MAGIC.fire, iceball: MAGIC.ice, lightning: MAGIC.lightning, arcane: MAGIC.arcane, fire: MAGIC.fire, ice: MAGIC.ice };
const spellHex = (spell: string | null) => (spell && Object.hasOwn(SPELL, spell) ? SPELL[spell] : MAGIC.default);

const _cam = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _to = new THREE.Vector3();
const _p = new THREE.Vector3();
const _tilt = new THREE.Quaternion(), _level = new THREE.Quaternion(), _none = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
/** How much of the deck's slope whoever stands on it takes on: the rest they lean against. */
const LEANS = 0.55;
/** Turn a body to face `yaw` in the world, `onDeck` laid on her slope (_tilt): the two make one turn, whose y alone is not to be set after. */
const turnTo = (o: THREE.Object3D, yaw: number, onDeck: boolean) => { o.quaternion.setFromAxisAngle(_up, yaw); if (onDeck) o.quaternion.premultiply(_tilt); };
const _danger = new THREE.Color(UI.color.danger);

type Quad = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
/** A quad over the world: drawn last, through whatever stands before it, so a friend is found behind a hill. */
const Over = React.forwardRef<Quad, ThreeElements['mesh'] & { map?: THREE.Texture | null; color?: string; order?: number }>(function Over({ geometry, map = null, color = '#ffffff', order = 0, visible = true, ...props }, ref) {
  return (
    <mesh ref={ref} geometry={geometry} renderOrder={900 + order} visible={visible} {...props}>
      <meshBasicMaterial map={map} color={color} transparent depthTest={false} depthWrite={false} fog={false} />
    </mesh>
  );
});

function Friend({ f }: { f: Known }) {
  const colour = colourHex(f.colour);
  const parts = sharedParts();
  const [who, setWho] = useState(f.hero ?? 0);
  const [armour, setArmour] = useState(f.armour), [dyes, setDyes] = useState(f.dyes);
  const gltf = useHero(who);
  const hero = useMemo(() => (gltf ? makeHero(gltf, colour) : null), [gltf, colour]);
  const m = useMemo(makeMotion, []);
  const life = useRef<{ hero: typeof hero; style: Style | ''; now: FriendLife | null; swims: boolean; on: '' | 'ship' | 'giant' | 'isle'; turned: number }>({ hero: null, style: '', now: null, swims: false, on: '', turned: 0 });
  const fight = useMemo(() => new FriendFight(f.id), [f.id]);
  useEffect(() => () => { fightEffects().drops(fight.f); grip.theirs.delete(f.id); }, [fight, f.id]);
  const holds = useRef<{ weapon: unknown; hero: typeof hero; style: Style | '' }>({ weapon: undefined, hero: null, style: '' });
  const [element, setElement] = useState<Element | null>(null);
  const rod = useRef<{ asked: boolean; now: FriendRod | null }>({ asked: false, now: null });
  const world = useRef<THREE.Group>(null!);
  const beast = useMemo((): BeastRead => ({ deed: { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 }, side: 0, flash: 0 }), []);
  const grows = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null!), body = useRef<THREE.Group>(null!), glow = useRef<Quad>(null!);
  const tag = useRef<THREE.Group>(null!), plate = useRef<Quad>(null!), bar = useRef<Quad>(null!), bubble = useRef<Quad>(null!), marker = useRef<Quad>(null!);
  const label = useMemo(() => canvasTexture(TAG_W, TAG_H, drawTag), []);
  const shown = useRef({ a: -1, b: -1, level: -1, locale: '', colour: '', emote: '', element: '' as string | null, spell: '' as string | null, size: 1, wings: 0, rises: RISES_SEC as number });
  const [winged, setWinged] = useState(false); // once seen as a dragon, its body stays at hand
  const flown = useMemo((): Flown => ({ on: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, breathes: false, threwAt: -Infinity }), []);
  const own = useMemo(() => new THREE.Color(colour), [colour]);
  const angles = useCallback(() => f.rod > 0 && f.alive !== false, [f]);
  const carried = useMemo(makeCarried, []), tread = useMemo(() => new FriendTread(), []);
  const top = useMemo(() => hero?.root.getObjectByName('head') ?? null, [hero]);
  const weapon = useCallback(() => (axeAway(f.weapon ?? undefined, f.id) ? null : f.weapon), [f]), mark = useCallback(() => Math.floor(f.plus / MARK_EVERY), [f]);
  // The friend as they stand on the ship: the same record but for the place, which is their place on her decks.
  const sailor = useMemo((): Aboard => Object.assign(Object.create(f), { x: 0, y: 0, z: 0, yaw: 0, steers: false, rudder: 0 }), [f]);

  useEffect(() => () => hero?.dispose(), [hero]);
  useLayoutEffect(() => hero?.paint(lookTold(dyes), colour), [hero, dyes, colour]);
  useEffect(() => () => { rod.current.now?.dispose(); rod.current = { asked: false, now: null }; }, [hero]);
  useEffect(() => () => label.map.dispose(), [label]);
  // The display face loads with the page, but a first friend can beat it: draw the name again once it is in.
  useEffect(() => {
    let live = true;
    document.fonts?.load?.("62px 'Lilita One'").then(() => { if (live) shown.current.a = -1; }, () => {});
    return () => { live = false; };
  }, []);

  useFrame(({ camera }, delta) => {
    const now = performance.now(), dt = realDelta(delta);
    const s = shown.current;
    // Aboard, everything about their body is the ship's: their stride is measured on her planks, and she is asked where they
    // are now, after she has moved, so they stand as still on her as she does under them.
    const ship = deckOf(f.deck);
    if (rod.current.now) rod.current.now.air.visible = false; // unless they are near enough to be posed
    let x = num(f.x), y = num(f.y), z = num(f.z), facing = num(f.yaw);
    if (ship && f.deck) {
      const hull = ship.hull();
      sailor.x = f.deck.x; sailor.y = f.deck.y; sailor.z = f.deck.z;
      sailor.steers = !f.deck.on && useGameStore.getState().helm === f.id;
      sailor.yaw = sailor.steers ? 0 : f.deck.yaw;
      sailor.rudder = hull.rudder;
      ship.onShip(f.deck, _p);
      x = _p.x; y = _p.y + EYE_OVER_FEET_M; z = _p.z;
      facing = sailor.yaw + hull.yaw;
    }
    stepMotion(m, ship ? sailor : f, delta, now);
    const c = stepCarried(carried, f, dt), busy = c.doing !== '';
    const feet = y - EYE_OVER_FEET_M;
    camera.getWorldPosition(_cam);
    camera.getWorldQuaternion(_q);
    const dist = hypot(x - _cam.x, y - _cam.y, z - _cam.z);
    const alive = f.alive !== false;

    root.current.position.set(x, feet, z);
    if (ship) {
      _level.setFromAxisAngle(_up, ship.hull().yaw);
      _tilt.copy(ship.turn).multiply(_level.invert()).slerp(_none, 1 - LEANS);
    }
    turnTo(root.current, facing + PI, !!ship); // the camera looks down -Z, the body faces +Z
    // Through the eyes of who carries them they would be two knees before the lens.
    root.current.visible = dist < DRAW_BODY_M && !(c.perched && dist < 0.9);

    const el = alive && isBeast(f.beast) ? f.beast : null;
    const form = el && BEASTS[el];
    if (alive && !busy && !f.gliding && f.beast !== 'giant' && f.beast !== 'dragon') tread.step(x, feet, z, m.speed, m.vy, { ground: f.grounded !== false, deck: ship ? (f.deck?.on ? 'stone' : 'wood') : null, heavy: el === 'ice' || el === 'arcane', dist, armour: f.armour, step: stepOf(lookTold(f.dyes), HEROES[who]?.id) }, now);
    else tread.rest();
    if (f.hero !== undefined && f.hero !== who) setWho(f.hero);
    if (f.armour !== armour) setArmour(f.armour);
    if (f.dyes !== dyes) setDyes(f.dyes);
    if (el !== s.element) {
      const was = el ?? s.element;
      if (s.element !== '' && was && dist < FIRE_SEEN_M) letGo(embers, root.current.position, tintOf(was as Element), el ? 0.75 : 0.5);
      s.element = el; beast.deed.bornAt = now; setElement(el);
    }
    if (el && grows.current) {
      const age = (now - beast.deed.bornAt) / 1000;
      grows.current.scale.setScalar(morphEntrance(age));
      beast.light = bornLight(age); beast.colour = ELEMENT_COLOR[el].glow;
    }
    // One who fell stands up out of the fire's light, as you do.
    if (!alive) s.rises = 0;
    else if (s.rises < RISES_SEC) {
      const step = worldDelta(delta);
      if (step > 0 && dist < FIRE_SEEN_M) madeAgain(embers, root.current.position, x, z, step, 1 - s.rises / RISES_SEC);
      s.rises += step;
    }
    // Grown as tall as the trees, or a dragon (powers/form.ts).
    const giant = alive && f.beast === 'giant', dragon = alive && f.beast === 'dragon';
    s.size += ((giant ? TALL : 1) - s.size) * (1 - exp(-dt * 6));
    s.wings += ((dragon ? 1 : 0) - s.wings) * (1 - exp(-dt * 6));
    if (dragon && !winged) setWinged(true);
    root.current.scale.setScalar(s.size);
    body.current.visible = !!hero && !form && s.wings < 0.5 && m.sunk < 0.999;
    flown.on = s.wings;
    if (s.wings > 0.01) Object.assign(flown, { x, y: feet + 0.95, z, yaw: num(f.yaw), pitch: num(f.pitch), vx: m.vx, vy: m.vy, vz: m.vz, breathes: now - num(f.fireAt, -1e9) < BREATH_MS });
    if (form) {
      const yaw = num((ship ? sailor : f).yaw), v = m.speed, d = beast.deed;
      d.speed = v; d.vy = m.vy; d.grounded = f.grounded !== false; d.strikeAt = num(f.swingAt); d.hurtAt = num(f.hurtAt);
      d.ahead = v > 0.1 ? (-m.vx * sin(yaw) - m.vz * cos(yaw)) / v : 1;
      beast.side = v > 0.1 ? (-m.vx * cos(yaw) + m.vz * sin(yaw)) / v : 0;
      beast.flash = m.flash;
    } else if (hero && dist < DRAW_BODY_M) {
      hero.far = dist > DETAIL_M;
      hero.light = 1 - 0.5 * m.away;
      const l = life.current, style = styleOf(f.weapon);
      if (l.hero !== hero || l.style !== style) {
        if (l.hero !== hero) l.now = null;
        l.hero = hero; l.style = style;
        // Until its moves have come, or if they never do, the puppet's poses stand in.
        heroMoves(style, true).then((motion) => { if (l.hero === hero && l.style === style) l.now = new FriendLife(hero.root, motion); }, () => {});
      }
      const h = holds.current;
      if (h.weapon !== f.weapon) { h.weapon = f.weapon; const w = weaponMoves(f.weapon ?? undefined); fightEffects().wields(fight.f, w.trail, w.art); }
      if (gltf && (h.hero !== hero || h.style !== style)) {
        h.hero = hero; h.style = style; fight.kit = null;
        kitOf(gltf.scene, style).then((kit) => { if (h.hero === hero && h.style === style) fight.kit = kit; }, () => {});
      }
      // Aboard, the body lives in the space of what carries it, its feet on her planks: what turns with her does not turn on her. Going
      // from one to another, it faces where it faced.
      const on = ship ? f.deck?.on ?? 'ship' : '', turned = ship ? ship.hull().yaw : 0;
      if (l.now && l.on !== on) l.now.body.yaw += l.turned - turned;
      l.on = on; l.turned = turned;
      if (l.now && ship && sailor.steers && alive) {
        // Both hands are the wheel's.
        hero.pose(m.pose, m.hipX, m.hipY, m.hipZ, 0);
        hero.stow.step(true, styleOf(f.weapon), dt);
        l.now.body.yaw = PI;
      } else if (l.now) {
        const mid = { x, y: feet + 0.95, z }, sea = ship || busy || !alive || f.gliding || f.grounded !== false ? null : openWaterFace(x, mid.y, z, (up) => !!GameMethods.castWorldRay?.(mid, UP, up));
        l.swims = sea !== null && isSwimming(feet, sea, false, l.swims);
        c.beat = undefined;
        if (!isDancing(c.doing)) rests(f.id); else { if (!l.now.body.has(c.doing)) teachDances(l.now.body.motion); else c.beat = dances(f.id, danceOf(c.doing), root.current.position, now); }
        const blow = alive && !ship ? fight.step(f, { x, y: feet, z }, num(f.yaw) + PI, dist < LOOSE_M * 2, s.size) : alive ? fight.step(f, { x, y: feet, z }, facing + PI, false) : null;
        if (ship) l.now.step(sailor, m, sailor.y, dt, now, undefined, undefined, blow, busy ? { doing: c.doing, yaw: c.yaw - ship.hull().yaw, perched: c.perched, beat: c.beat } : null, theirs.get(f.id));
        else l.now.step(f, m, feet, dt, now, dist < FEET_M && s.size < 1.1 && !busy ? groundAt : undefined, l.swims ? seaFaceAt : undefined, blow, c, theirs.get(f.id));
        hero.stow.step((l.swims || !!f.gliding || (busy && !c.on)) && !f.rod, styleOf(f.weapon), dt);
        turnTo(root.current, l.now.body.yaw + (ship ? ship.hull().yaw : 0), !!ship);
        if (f.id !== undefined) bodyYaw.set(f.id, l.now.body.yaw - PI);
        hero.root.position.y = -0.75 * m.sunk;
        // The rod comes with the first line they cast (fishing/friendRod.ts).
        const r = rod.current;
        if (f.rod && !r.asked) { r.asked = true; askAgain(() => import('../../fishing/friendRod.ts')).then((made) => { if (rod.current !== r) return; r.now = new made.FriendRod(hero); world.current.add(r.now.air); }, () => {}); }
        r.now?.step(alive ? f.rod : 0, root.current, facing, dt, wyrmOf(f));
        if (m.glide > 0.02) hero.clasp(m.glide); // both hands about the kite's bar
        // In the saddle their eyes are where the rider's own are (fight/FightHero.tsx).
        if (c.on && top) { root.current.updateMatrixWorld(true); root.current.position.y += y + c.lift - 0.1 - top.getWorldPosition(_p).y; }
      } else hero.pose(m.pose, m.hipX, m.hipY, m.hipZ, m.cast);
      hero.lantern!.glow(dt, lanternLit());
      hero.intent = m.speed > 0.5; hero.shut = alive ? 0 : 0.85; hero.watch = dist < 7 ? _cam : null; // near, they look back at you
      hero.handsFull = styleOf(f.weapon) !== 'sword' || l.swims || !!f.gliding || busy || f.rod > 0;
      hero.guards = fight.f.guard.up;
      if (dist < LOOSE_M) stepLoose(hero, delta);
      else if (hero.worn?.shield) { hero.root.updateWorldMatrix(true, true); hero.worn.shield.step(dt, hero.handsFull, hero.guards); }
    }
    fight.rest();
    if (hero && dist < DETAIL_M * 3 && alive && root.current.visible && body.current.visible) {
      const mine = grip.theirs.get(f.id);
      const held = angles() ? null : weapon();
      if (mine?.hand === hero.fistR) mine.weapon = held; else grip.theirs.set(f.id, { hand: hero.fistR, weapon: held, palm: hero.palm });
      grip.posed?.(hero.fistR, dt, f.id);
      holdsBack(fightEffects(), fight.f, hero.fistR, held, theirs.get(f.id)?.lit?.el ?? null, false, s.size);
    } else grip.theirs.delete(f.id);

    // One soft light: a downed friend's place, a beast's heart, or the spell in the hand.
    const g = glow.current;
    const ghost = m.mark, waits = ghost > 0.01 && m.sunk < 0.01; // for a hand up
    g.visible = root.current.visible && (ghost > 0.01 || !!form || (!!hero && m.glow > 0.01));
    if (g.visible) {
      const pulse = 1 + 0.12 * sin(now * 0.003);
      if (ghost > 0.01) {
        g.position.set(x, feet + 0.45 + 0.06 * sin(now * 0.0016), z);
        g.material.color.copy(own); g.material.opacity = 0.75 * ghost; g.scale.setScalar(1.5 * pulse);
        s.spell = '';
      } else if (el && form) {
        const [cx, cy, cz] = form.heart;
        _p.set(cx, cy + beastLift(el), cz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, root.current.rotation.y);
        g.position.set(x + _p.x, feet + _p.y, z + _p.z);
        if (s.spell !== f.beast) { s.spell = f.beast; g.material.color.set(ELEMENT_COLOR[el].glow).multiplyScalar(1.6); }
        g.material.opacity = 0.22 + 0.5 * m.glow; g.scale.setScalar(form.height * 1.6 * pulse * (1 + 0.5 * m.glow));
      } else if (hero) {
        root.current.updateMatrixWorld();
        g.position.set(0, -0.12, 0.05).applyMatrix4(hero.palm.matrixWorld);
        if (s.spell !== f.spell) { s.spell = f.spell; g.material.color.set(spellHex(f.spell)).multiplyScalar(1.4); }
        g.material.opacity = m.glow; g.scale.setScalar(0.3 + 0.55 * m.glow);
      }
      g.quaternion.copy(_q);
    }

    // Over the head. A quad's size follows its distance, so near or far the name reads the same.
    const tall = form ? form.height + 0.6 : s.wings > 0.5 ? 3.4 : 2.35 * s.size * HEROES[who].tall;
    const over = feet + c.lift + lerp(lerp(tall, 1.8, m.away), 1.3, m.down);
    const near = 1 - ease((dist - FAR_FROM_M) / (FAR_AT_M - FAR_FROM_M));
    const size = max(0.45, dist / 7.5); // of one at hand too: it stood over half the picture
    const named = !titleViewOn() && !useGameStore.getState().missionShot && !pictureAsked(); // as every other name (render/Nametags.tsx)
    tag.current.visible = named && near > 0.01;
    if (tag.current.visible) {
      const locale = useGameStore.getState().locale || 'en';
      const level = num(f.level) | 0;
      const n = f.name;
      const na = Array.isArray(n) ? n[0] : 0, nb = Array.isArray(n) ? n[1] : 0;
      if (s.a !== na || s.b !== nb || s.level !== level || s.locale !== locale || s.colour !== colour) {
        s.a = na; s.b = nb; s.level = level; s.locale = locale; s.colour = colour;
        label.redraw(whoText(f, locale), level, colour);
      }
      tag.current.position.set(x, over + 0.28 * size, z);
      tag.current.quaternion.copy(_q);
      tag.current.scale.setScalar(size);
      const seen = near * (1 - 0.35 * m.away);
      plate.current.material.opacity = seen;
      const health = alive ? clamp01(num(f.health, 1)) : 0;
      bar.current.visible = health > 0;
      bar.current.scale.x = max(0.001, health) * BAR.w / TAG_W * TAG_M;
      bar.current.material.color.copy(health < 0.25 ? _danger : own);
      bar.current.material.opacity = seen;

      const e = f.emote;
      const kind = e && Object.hasOwn(EMOTES, e.kind) ? e.kind as EmoteKind : null;
      const at = e && kind ? since(e.at, now) * 1000 : Infinity;
      const says = !!kind && at >= 0 && at < EMOTE_MS && alive;
      const asleep = !says && m.away > 0.5;
      bubble.current.visible = says || asleep;
      if (bubble.current.visible) {
        const picture = says ? kind : 'asleep';
        if (s.emote !== picture) { s.emote = picture; bubble.current.material.map = says ? parts.icons[kind] : parts.asleep; }
        const k = clamp01(at / 200);
        const pop = says ? (1 + 1.1 * (1 - k) * k * 2) * ease(k * 1.6) : 0.62;
        bubble.current.scale.setScalar(max(0.01, 0.86 * pop));
        bubble.current.position.set(asleep ? 0.42 : 0, (asleep ? 0.42 : 0.68) + (asleep ? 0.05 * sin(now * 0.0016) : 0.02 * sin(now * 0.005)), 0.02);
        bubble.current.material.opacity = near * (says ? clamp01((EMOTE_MS - at) / 250) : 0.9);
      }
    }

    // Past the tag's reach, a mark of constant size in their colour.
    const mk = marker.current;
    mk.visible = named && (near < 0.99 || ghost > 0.01);
    if (mk.visible && near > 0.5) { // the place a downed friend rises from
      mk.position.set(x, feet + 0.62 + 0.05 * sin(now * 0.0016), z);
      mk.quaternion.copy(_q);
      const tall = max(0.6, dist * 0.04);
      mk.scale.set(tall * 0.75, tall, 1);
      mk.material.opacity = 0.9 * ghost;
    } else if (mk.visible) {
      _to.set(x - _cam.x, over + 0.3 - _cam.y, z - _cam.z);
      const reachM = min(dist, MARKER_REACH_M);
      mk.position.copy(_cam).addScaledVector(_to.normalize(), reachM);
      mk.quaternion.copy(_q);
      const px = 2 * reachM / camera.projectionMatrix.elements[5]; // the view's height, m, at the marker
      const beat = 0.036 * (waits ? 1.35 + 0.3 * sin(now * 0.006) : 1);
      mk.scale.set(px * beat * 0.75, px * beat, 1);
      mk.material.opacity = (1 - near) * (alive || waits ? 0.95 : 0.55);
    }
  });

  return (
    <group ref={world} name="friend" userData={{ friend: f.id }}>
      <group ref={root}>
        <group ref={body}>
          {hero && <HeroBody key={hero.root.uuid} hero={hero} armour={inStyle(armour, lookTold(dyes).style)} weapon={weapon} mark={mark} away={angles} />}
        </group>
        <FriendKite m={m} over={EYE_OVER_FEET_M} cloth={swatchOf(lookTold(dyes), 'cloth') ?? colour} />
        {element && <group ref={grows} position={[0, beastLift(element), 0]}><BeastBody element={element} read={() => beast} /></group>}
      </group>
      {winged && <WornDragon read={() => flown} />}
      <FriendWays f={f} carried={carried} hero={hero} />
      <mesh ref={glow} geometry={parts.quad} visible={false} renderOrder={6}>
        <meshBasicMaterial map={parts.glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </mesh>
      <group ref={tag} visible={false} name="friend-tag">
        <Over ref={plate} geometry={parts.quad} map={label.map} scale={[TAG_M, TAG_M * TAG_H / TAG_W, 1]} />
        <Over ref={bar} geometry={parts.fill} order={1}
          position={[(BAR.x / TAG_W - 0.5) * TAG_M, (0.5 - (BAR.y + BAR.h / 2) / TAG_H) * TAG_M * TAG_H / TAG_W, 0.005]}
          scale={[1, BAR.h / TAG_W * TAG_M, 1]} />
        <Over ref={bubble} geometry={parts.quad} map={parts.asleep} order={2} visible={false} />
      </group>
      <Over ref={marker} geometry={parts.quad} map={parts.marker} color={colour} order={3} visible={false} name="friend-marker" />
    </group>
  );
}

/**
 * Every friend in the world. `friends` returns the session's live records; `version` is a number that changes when one
 * joins or leaves, or changes name or colour, and is the only thing that renders React again.
 */
function Friends({ friends }: { friends?: () => readonly Known[]; version: unknown }) {
  const list = friends?.() ?? [];
  return <group name="friends">{list.map((f) => (f ? <Friend key={f.id} f={f} /> : null))}</group>;
}

export default memo(Friends, (a, b) => a.version === b.version);
