// A loaded character model as a drawable instance (render/CharacterBody.jsx): its own bones, its clips, and how they
// play by the body's ground speed. Lazy with the body (render/characterModels.js loads both with the first model).
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { windupRamp, WINDUP_MS } from '../game/attackTelegraph.js';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.js';

// The walk clip's stride is authored for this ground speed: two steps a second of about 0.65 m each (the legs swing 26
// degrees either way from a 0.75 m hip). A slower or faster walk plays the clip slower or faster, so the feet keep pace
// with the ground; the patrol's 0.5 m/s (game/npcRoutine.js) plays it at about 0.4.
export const WALK_MPS = 1.3;
// Below this ground speed, in m/s, the body stands.
export const WALK_FROM_MPS = 0.15;
// How fast the walk fades in and out, a second: about a quarter second either way.
const BLEND_RATE = 4;
// The flinch the mob render draws after a hit lands (render/MobModel.jsx), which the hit clip fills.
export const HIT_MS = 250;
// The clips a model may carry for a fight, each played in place of idle and walk while it lasts.
const COMBAT_CLIPS = ['windup', 'strike', 'hit', 'death'];

/**
 * The combat clip a mob's body takes this frame and how far through it (0 to 1), from the stamps the mob render reads:
 * the death dissolve (`dyingUntil`, wall clock) wins, then the flinch after a hit (`lastHit`, wall clock), then the
 * windup (`windupUntil`, world clock), then the strike, for `strikeMs` after the worker's `lastAttackTime` (world clock).
 * `out` is filled and returned; null means none, and idle and walk play. Allocates nothing.
 */
export function combatPose(entity, now, wnow, strikeMs, out) {
  if (!entity) return null;
  if (entity.dyingUntil) {
    out.clip = 'death';
    out.t = windupRamp(now, entity.dyingUntil, DEATH_DISSOLVE_MS);
    return out;
  }
  const sinceHit = entity.lastHit ? now - entity.lastHit : Infinity;
  if (sinceHit >= 0 && sinceHit < HIT_MS) {
    out.clip = 'hit';
    out.t = sinceHit / HIT_MS;
    return out;
  }
  if (entity.windupUntil && wnow < entity.windupUntil) {
    out.clip = 'windup';
    out.t = windupRamp(wnow, entity.windupUntil, WINDUP_MS);
    return out;
  }
  const sinceStrike = entity.lastAttackTime ? wnow - entity.lastAttackTime : Infinity;
  if (strikeMs > 0 && sinceStrike >= 0 && sinceStrike < strikeMs) {
    out.clip = 'strike';
    out.t = sinceStrike / strikeMs;
    return out;
  }
  return null;
}

/**
 * One drawable copy of a loaded model: its own bones and skinned meshes (SkeletonUtils.clone, so two characters never
 * share a pose), an AnimationMixer on them, and the idle and walk clips playing, the walk at weight 0. `meshes` lists
 * each skinned mesh with its part: the `body` wears the ink outline; the `face` paint (a mesh named `*-face`) does not,
 * nor does the `glow` (`*-glow`, a hostile's eyes, drawn unlit and only while it is hostile).
 */
export function makeCharacterInstance(gltf) {
  const root = cloneSkinned(gltf.scene);
  const meshes = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const part = /-face$/.test(o.name) ? 'face' : /-glow$/.test(o.name) ? 'glow' : 'body';
    meshes.push({ mesh: o, part, outline: part === 'body' });
  });
  if (!meshes.some((m) => m.part === 'body')) throw new Error('character model has no skinned body');
  const mixer = new THREE.AnimationMixer(root);
  const clip = (name) => gltf.animations.find((a) => a.name === name) || null;
  const idle = clip('idle') && mixer.clipAction(clip('idle'));
  const walk = clip('walk') && mixer.clipAction(clip('walk'));
  if (idle) idle.play();
  if (walk) { walk.play(); walk.setEffectiveWeight(0); }
  // A combat clip is scrubbed, not played: paused, its time set each frame from the fight's own clocks.
  const combat = {};
  for (const name of COMBAT_CLIPS) {
    if (!clip(name)) continue;
    const a = mixer.clipAction(clip(name));
    a.play();
    a.paused = true;
    a.setEffectiveWeight(0);
    combat[name] = a;
  }
  const strikeMs = combat.strike ? combat.strike.getClip().duration * 1000 : 0;
  return { root, meshes, mixer, idle, walk, walkWeight: 0, combat, strikeMs, pose: { clip: '', t: 0 } };
}

/**
 * Advance an instance by `dt` world seconds while its body moves over the ground at `mps` metres a second: the walk
 * fades in when it moves and out when it stands, at the rate its stride matches. A `pose` from combatPose whose clip
 * the model carries holds that clip at its point, alone, until the pose ends. Allocates nothing.
 */
export function stepCharacter(inst, dt, mps, pose = null) {
  const moving = mps > WALK_FROM_MPS;
  const target = moving ? 1 : 0;
  const k = Math.min(1, dt * BLEND_RATE);
  inst.walkWeight += (target - inst.walkWeight) * k;
  if (Math.abs(inst.walkWeight - target) < 1e-3) inst.walkWeight = target;
  if (inst.walk) {
    inst.walk.setEffectiveWeight(inst.walkWeight);
    inst.walk.setEffectiveTimeScale(moving ? Math.min(2.5, Math.max(0.3, mps / WALK_MPS)) : 1);
  }
  if (inst.idle) inst.idle.setEffectiveWeight(1 - inst.walkWeight);
  const held = pose && inst.combat[pose.clip];
  for (const name of COMBAT_CLIPS) {
    const a = inst.combat[name];
    if (a) a.setEffectiveWeight(a === held ? 1 : 0);
  }
  if (held) {
    // Just short of the end, so a clip at t = 1 holds its last pose rather than wrapping to its first.
    held.time = Math.min(1, Math.max(0, pose.t)) * held.getClip().duration * 0.999;
    if (inst.walk) inst.walk.setEffectiveWeight(0);
    if (inst.idle) inst.idle.setEffectiveWeight(0);
  }
  inst.mixer.update(dt);
}
