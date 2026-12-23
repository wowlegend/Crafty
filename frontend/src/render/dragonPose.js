// What the Shadow Dragon's authored body (render/models/boss-dragon.glb, render/DragonBody.jsx) shows each frame, read
// from the fight's own record (game/bossCombat.js, game/dragonMoves.js) and where the body moved: a loop on the clock
// (idle, walk, glide, flap, hover) and, over it on the bones it keys, a held clip scrubbed from the fight's timers. The
// record is read, never written; what it does not keep (that a windup ran out rather than being dodged, that a hit
// landed, how fast the body moves) this module remembers in its own `mem`. Pure: no three, no React.
import { DRAGON_MOVES } from '../game/dragonMoves.js';
import { windupRamp } from '../game/attackTelegraph.js';
import { DRAGON_DEATH_S } from '../game/slowMo.js';

/** The length in seconds of each held clip the model carries (scripts/art/build-dragon.py at 24 frames a second). */
export const DRAGON_CLIP_S = Object.freeze({
  windup_bite: 12 / 24, bite: 8 / 24, windup_breath: 18 / 24, breath: 12 / 24, roar: 18 / 24, hit: 6 / 24,
  stagger: 24 / 24, death: DRAGON_DEATH_S,
});
/** The roar clip's first part is its windup, rearing back with the jaw opening: it peaks at frame 8. */
export const ROAR_PEAK_S = 8 / 24;
/** How long after a hit lands the body flinches: the hit clip's length. */
export const DRAGON_HIT_MS = DRAGON_CLIP_S.hit * 1000;

// Which clips tell each move: the bites draw the head back and snap; the fireball and the lava are breathed; the roar
// and the summon are roared.
const TELL = Object.freeze({
  bite: ['windup_bite', 'bite'], swoop: ['windup_bite', 'bite'], charge: ['windup_bite', 'bite'], diveBomb: ['windup_bite', 'bite'],
  fireball: ['windup_breath', 'breath'], lava: ['windup_breath', 'breath'], breath: ['windup_breath', 'breath'],
  roar: ['roar', 'roar'], summon: ['roar', 'roar'], barrage: ['roar', 'roar'], rage: ['roar', 'roar'],
});
/** Where in the breath clip the jaws are widest: held there for as long as it breathes. */
const BREATH_HELD_S = 5 / 24;

// The loop by the body's motion: smoothed over about a fifth of a second, and a new loop taken only once it has held
// for LOOP_HOLD_S, so the gentle bob of the circling flight does not flicker the wings between two clips every frame.
const SMOOTH_S = 0.2;
const LOOP_HOLD_S = 0.4;
// On the ground, the body walks above this speed in m/s; in the air it hovers below HOVER_MPS, beats its wings while it
// climbs faster than CLIMB_MPS, and otherwise glides.
const WALK_FROM_MPS = 0.6;
const HOVER_MPS = 1;
const CLIMB_MPS = 0.5;
// The walk clip's stride is authored for this speed: the dragon's tier-0 flight speed (game/bossConfig.js).
export const DRAGON_WALK_MPS = 4;

/** A fresh memory for one dragon body. */
export function makeDragonMemory() {
  return {
    has: false, x: 0, y: 0, z: 0, speed: 0, climb: 0,
    loop: 'idle', candidate: 'idle', candidateFor: 0,
    move: null, until: 0, released: null, releasedAt: -Infinity,
    health: null, hitAt: -Infinity,
  };
}

/** A fresh pose to fill. */
export function makeDragonPose() {
  return { loop: 'idle', rate: 1, held: null, t: 0 };
}

function chooseLoop(mem, airborne) {
  if (!airborne) return mem.speed > WALK_FROM_MPS ? 'walk' : 'idle';
  if (mem.speed < HOVER_MPS) return 'hover';
  return mem.climb > CLIMB_MPS ? 'flap' : 'glide';
}

/**
 * The pose for this frame, written into `out`: `loop` and its `rate`, and the `held` clip (or null) at `t` seconds in.
 * `rec` is the fight's record at world time `now` (ms), the body stands at (x, y, z) after a step of `dt` world seconds,
 * and `rec.dyingAt` (ms, 0 for none) starts the death. In order: the death; staggered or knocked down, the stagger; a
 * windup running, its tell scrubbed by how far through it is; a windup that ran out, its strike, played from then; a hit
 * that just landed, the flinch; else none.
 */
export function dragonPose(rec, mem, now, x, y, z, dt, out) {
  // Motion: metres a second, smoothed.
  if (mem.has && dt > 0) {
    const k = Math.min(1, dt / SMOOTH_S);
    const speed = Math.hypot(x - mem.x, z - mem.z) / dt;
    const climb = (y - mem.y) / dt;
    mem.speed += (speed - mem.speed) * k;
    mem.climb += (climb - mem.climb) * k;
  }
  mem.has = true;
  mem.x = x; mem.y = y; mem.z = z;
  const want = chooseLoop(mem, !!rec.airborne);
  if (want === mem.loop) {
    mem.candidate = want; mem.candidateFor = 0;
  } else if (want === mem.candidate) {
    mem.candidateFor += dt;
    if (mem.candidateFor >= LOOP_HOLD_S) { mem.loop = want; mem.candidateFor = 0; }
  } else {
    mem.candidate = want; mem.candidateFor = 0;
  }
  out.loop = mem.loop;
  out.rate = mem.loop === 'walk' ? Math.min(2, Math.max(0.5, mem.speed / DRAGON_WALK_MPS)) : 1;

  // The fight's memory. A move the record no longer holds was released if its windup ran its course; one cleared
  // before its time was cancelled (a perfect dodge, a stagger) and strikes nothing.
  const until = rec.move ? (rec.windupUntil || rec.castUntil) : 0;
  if (mem.move && rec.move !== mem.move && mem.until > 0 && now >= mem.until) {
    mem.released = mem.move; mem.releasedAt = mem.until;
  }
  mem.move = rec.move || null;
  mem.until = until;
  if (mem.health !== null && rec.health < mem.health) mem.hitAt = now;
  mem.health = rec.health;

  out.held = null;
  out.t = 0;
  if (rec.dyingAt > 0) {
    out.held = 'death';
    out.t = Math.min(DRAGON_CLIP_S.death, Math.max(0, (now - rec.dyingAt) / 1000));
    return out;
  }
  if (rec.staggerUntil > now || rec.knockdownUntil > now) {
    // Held down for as long as the record says, the sag breathing on a one-second loop.
    out.held = 'stagger';
    out.t = ((now / 1000) % DRAGON_CLIP_S.stagger + DRAGON_CLIP_S.stagger) % DRAGON_CLIP_S.stagger;
    return out;
  }
  if (rec.move && TELL[rec.move] && until > 0) {
    const clip = TELL[rec.move][0];
    const ramp = windupRamp(now, until, DRAGON_MOVES[rec.move].windupMs);
    out.held = clip;
    out.t = ramp * (clip === 'roar' ? ROAR_PEAK_S : DRAGON_CLIP_S[clip]);
    return out;
  }
  if (rec.strike === 'breath') {
    out.held = 'breath';
    out.t = BREATH_HELD_S;
    return out;
  }
  if (mem.released && TELL[mem.released]) {
    const clip = TELL[mem.released][1];
    const since = (now - mem.releasedAt) / 1000;
    const from = clip === 'roar' ? ROAR_PEAK_S : 0;
    if (from + since < DRAGON_CLIP_S[clip]) {
      out.held = clip;
      out.t = from + since;
      return out;
    }
    mem.released = null;
  }
  const sinceHit = now - mem.hitAt;
  if (sinceHit >= 0 && sinceHit < DRAGON_HIT_MS) {
    out.held = 'hit';
    out.t = sinceHit / 1000;
  }
  return out;
}

/**
 * The pose of a dragon the lookbook holds (render/lookbookState.js lookbookDragonHold): 'staggered' sags halfway
 * through the stagger; a held tell (a move's name) is its windup `ramp` of the way through; anything else stands idle.
 * Written into `out` and returned.
 */
export function heldTellPose(hold, ramp, out) {
  out.loop = 'idle';
  out.rate = 1;
  out.held = null;
  out.t = 0;
  if (hold === 'staggered') {
    out.held = 'stagger';
    out.t = DRAGON_CLIP_S.stagger / 2;
  } else if (TELL[hold]) {
    const clip = TELL[hold][0];
    out.held = clip;
    out.t = Math.min(1, Math.max(0, ramp)) * (clip === 'roar' ? ROAR_PEAK_S : DRAGON_CLIP_S[clip]);
  }
  return out;
}
