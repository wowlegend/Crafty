// A loaded character model as a drawable instance (render/CharacterBody.tsx): its own bones, its clips, and how they
// play by the body's ground speed. Lazy with the body (render/characterModels.ts loads both with the first model).
import { eyesOf, stepGaze, type Gaze } from './gaze.ts';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Mob } from '../ecs/entity.ts';
import type { Motion } from '../motion/pack.ts';
import type { Point } from '../types/place.ts';
import { cloneSkinned } from './cloneSkinned.ts';
import { windupRamp, WINDUP_MS } from '../game/attackTelegraph.ts';
import { DEATH_FALL_MS, DEATH_DISSOLVE_MS } from '../game/deathFx.ts';
import { FlatBones } from './flatBones.ts';
import { makeSprings, type SpringSpec } from './springBones.ts';
import { makeRecorded, stepRecorded, type Fighter, type Recorded } from './recorded.ts';
import { canCrawl, makeCrawling, stepCrawling, type Crawling } from './crawling.ts';
import { bonesOf } from '../fight/bend.ts';
import { Felled } from '../fight/felled.ts';

// The ground speed the walk and run clips are keyed for, in m/s, where the model does not say (its scene extras walkMps
// and runMps, scripts/art/sculpt): at that speed a planted foot holds its place on the ground.
export const WALK_MPS = 1.3;
// Below this ground speed, in m/s, the body stands.
export const WALK_FROM_MPS = 0.15;
// How fast one gait gives way to another, a second.
const BLEND_RATE = 6;
// How fast a fight's clip takes the body and lets it go, a second: about 60 ms in, so a blow still lands on time.
const TAKE_RATE = 22;
const RELEASE_RATE = 9;
// The flinch after a hit, where the model's own hit clip does not say.
export const HIT_MS = 250;
// The clips a model may carry for a fight, each played in place of the gaits while it lasts.
const COMBAT_CLIPS = ['windup', 'strike', 'hit', 'death', 'stagger', 'stampup', 'stamp'] as const;
// The clips a friendly body plays of its own accord: a greeting, its trade; a pet's joy and its howl.
const FOLK_CLIPS = ['joy', 'howl'] as const;
type CombatClip = typeof COMBAT_CLIPS[number];
type FolkClip = typeof FOLK_CLIPS[number];
type Actions<Name extends string> = Partial<Record<Name, THREE.AnimationAction>>;
/** The clip that has a body, and how far through it, 0 to 1. */
export interface ClipPose { clip: CombatClip | FolkClip | ''; t: number }
/** The stamps its fight is read from. */
type Stamps = Partial<Pick<Mob, 'dyingUntil' | 'lastHit' | 'windupMs' | 'windupUntil' | 'lastAttackTime' | 'warnAt' | 'waveAt' | 'crackedAt'>>;

/**
 * The combat clip a mob's body takes this frame and how far through it (0 to 1), from the stamps the mob render reads:
 * the death (`dyingUntil`, wall clock: the fall, then the dissolve) wins, then the flinch after a hit (`lastHit`, wall clock), then the
 * windup (`windupUntil`, world clock), then the strike, for `strikeMs` after the worker's `lastAttackTime` (world clock).
 * A body with clips of its own for a mission's stamps (`clips`, its combat actions) plays those ahead of a blow.
 * `out` is filled and returned; null means none, and idle and walk play. Allocates nothing.
 */
export function combatPose(entity: Stamps | null, now: number, wnow: number, strikeMs: number, out: ClipPose, hitMs = HIT_MS, clips: Actions<CombatClip> | null = null): ClipPose | null {
  if (!entity) return null;
  if (entity.dyingUntil) {
    out.clip = 'death';
    out.t = Math.min(1, Math.max(0, now - entity.dyingUntil + DEATH_DISSOLVE_MS) / DEATH_FALL_MS);
    return out;
  }
  const sinceHit = entity.lastHit ? now - entity.lastHit : Infinity;
  if (sinceHit >= 0 && sinceHit < hitMs) {
    out.clip = 'hit';
    out.t = sinceHit / hitMs;
    return out;
  }
  if (clips) {
    const t = guardianPose(entity, wnow, clips, out);
    if (t) return t;
  }
  if (entity.windupUntil && wnow < entity.windupUntil) {
    out.clip = 'windup';
    out.t = windupRamp(wnow, entity.windupUntil, entity.windupMs || WINDUP_MS);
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
 * A baked model carries each mesh twice on the same vertices: as sculpted, and `*-far` with a fifth of the triangles. Both
 * lists go into one index buffer, so a body picks one with its geometry's draw range at each draw (drawAs) and is still
 * one mesh with one material. Done once for a loaded model.
 */
export function foldFar(gltf: GLTF): GLTF {
  const byName = new Map<string, THREE.SkinnedMesh>();
  gltf.scene.traverse((o) => { if (o.isSkinnedMesh) byName.set(o.name, o as THREE.SkinnedMesh); });
  for (const [name, far] of byName) {
    const mesh = /-far$/.test(name) && byName.get(name.slice(0, -4));
    if (!mesh) continue;
    const a = mesh.geometry.index!.array, b = far.geometry.index!.array;
    const both = new (a.constructor as new (n: number) => typeof a)(a.length + b.length);
    both.set(a); both.set(b, a.length);
    mesh.geometry.setIndex(new THREE.BufferAttribute(both, 1));
    mesh.geometry.userData.ranges = { near: [0, a.length], far: [a.length, b.length] };
    mesh.geometry.setDrawRange(0, a.length);
    far.removeFromParent();
  }
  return gltf;
}

/** Draw `geometry` next as its sculpted self or its far copy, where it has one. */
export function drawAs(geometry: THREE.BufferGeometry, which: 'near' | 'far') {
  const r: [start: number, count: number] | undefined = geometry.userData.ranges?.[which];
  if (r) geometry.setDrawRange(r[0], r[1]);
}

/** A guardian's own moves (the Silt Warden's, missions/bell/warden.ts): reeling once its crust is cracked off, the stamp it
 *  warns of, and the stamp. */
function guardianPose(e: Stamps, wnow: number, clips: Actions<CombatClip>, out: ClipPose): ClipPose | null {
  const { stagger, stampup, stamp } = clips;
  const span = (clip: THREE.AnimationAction | undefined, name: CombatClip, since: number) => {
    const ms = clip ? clip.getClip().duration * 1000 : 0;
    if (!(since >= 0 && since < ms)) return null;
    out.clip = name;
    out.t = since / ms;
    return out;
  };
  return (e.crackedAt && span(stagger, 'stagger', wnow - e.crackedAt))
    || (e.warnAt && span(stampup, 'stampup', wnow - e.warnAt))
    || (e.waveAt && span(stamp, 'stamp', wnow - e.waveAt)) || null;
}

export type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
/** What of itself a model says in its scene's extras (scripts/art/sculpt). */
export interface ModelSays { walkMps?: number; runMps?: number; springs?: SpringSpec[]; glow?: number }

/** How many bodies there have been. Each begins elsewhere in its breath and its stride: a wave that comes up together stood and marched as one. */
let made = 0;

/**
 * One drawable copy of a loaded model: its own bones and skinned meshes (render/cloneSkinned.ts, so two characters never
 * share a pose), an AnimationMixer on them, and every clip playing at weight 0 but the idle. `meshes` lists each skinned
 * mesh with its part: the `body` wears the ink outline; the `face` paint (a mesh named `*-face`) does not, nor does the
 * `glow` (`*-glow`, drawn unlit: eyes, embers). A `crust` (`*-crust`) is worn only while its entity is `crusted`. `real`:
 * the mesh has baked maps and wears the realistic material, with no ink. With `motion` (motion/pack.ts) it moves by recorded clips
 * instead of the model's own.
 */
export function makeCharacterInstance(gltf: GLTF, motion: Motion | null = null) {
  const root = cloneSkinned(gltf.scene);
  const meshes: { mesh: Skinned; part: 'face' | 'glow' | 'crust' | 'body'; real: boolean; outline: boolean }[] = [];
  root.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const o = node as Skinned;
    const part = /-face$/.test(o.name) ? 'face' : /-glow$/.test(o.name) ? 'glow' : /-crust$/.test(o.name) ? 'crust' : 'body';
    const real = !!o.material?.normalMap;
    meshes.push({ mesh: o, part, real, outline: part === 'body' });
  });
  if (!meshes.some((m) => m.part === 'body')) throw new Error('character model has no skinned body');
  const mixer = new THREE.AnimationMixer(root);
  const extras: ModelSays = gltf.scene.userData || {};
  // Its own clips are for a body that nothing else moves: made for one that never steps them, they were a third of what it cost to bring it in.
  const crawls = canCrawl(root), clips = motion || crawls ? [] : gltf.animations;
  const action = (name: string) => {
    const c = clips.find((a) => a.name === name);
    if (!c) return null;
    const a = mixer.clipAction(c);
    a.play();
    a.setEffectiveWeight(0);
    return a;
  };
  const idle = action('idle');
  if (idle) idle.setEffectiveWeight(1);
  // The gaits are stepped by hand on one shared phase, so a walk becomes a run on the same foot.
  const walk = action('walk');
  const run = action('run');
  for (const a of [walk, run]) if (a) a.paused = true;
  // A combat clip is scrubbed, not played: paused, its time set each frame from the fight's own clocks.
  const scrubbed = <Name extends string>(names: readonly Name[]) => {
    const out: Actions<Name> = {};
    for (const name of names) {
      const a = action(name);
      if (a) { a.paused = true; out[name] = a; }
    }
    return out;
  };
  const combat = scrubbed(COMBAT_CLIPS);
  const folk = scrubbed(FOLK_CLIPS);
  // Bones moved after the mixer (a turned head, a swung braid). The mixer writes a bone only when its clip's value
  // changes, so each frame starts by putting back what the clip last gave, or the turns would pile up.
  const springs = makeSprings(root, extras.springs);
  const head = root.getObjectByName('head') || null;
  const neck = root.getObjectByName('neck') || null;
  root.updateMatrixWorld(true);
  const bones = bonesOf(root); // what gives way to a blow (fight/bend.ts)
  const moved = [...new Set([head, neck, ...springs.map((s) => s.bone), ...Object.values(bones)])].filter((bone) => bone != null).map((bone) => ({ bone, q: bone.quaternion.clone() }));
  const flat = new FlatBones(root, new Set(meshes.map((m) => m.mesh.skeleton)), springs);
  const ms = (a: THREE.AnimationAction | undefined) => (a ? a.getClip().duration * 1000 : 0);
  const u = (made * 0.618034) % 1, recorded = motion ? makeRecorded(root, motion, true) : null, crawling = crawls ? makeCrawling(root) : null;
  recorded?.body.begin(u, made);
  made += 1;
  if (crawling) crawling.body.phase = u;
  if (idle) idle.time = u * idle.getClip().duration;
  return {
    recorded, crawling,
    root, flat, meshes, mixer, idle, walk, run, combat, folk,
    head, neck, springs, moved, bones, gaze: eyesOf(root), felled: Felled.for(root), headY: head ? head.matrixWorld.elements[13] : 1,
    walkMps: extras.walkMps || WALK_MPS, runMps: extras.runMps || 0,
    walkWeight: 0, runWeight: 0, phase: u, taken: null as THREE.AnimationAction | null, takenWeight: 0, look: { yaw: 0, pitch: 0 },
    strikeMs: ms(combat.strike), hitMs: ms(combat.hit) || HIT_MS, pose: { clip: '', t: 0 } as ClipPose,
  };
}
export type CharacterInstance = ReturnType<typeof makeCharacterInstance>;

const toward = (v: number, target: number, k: number) => (Math.abs(target - v) < 1e-3 ? target : v + (target - v) * k);

/**
 * Advance an instance by `dt` world seconds while its body moves over the ground at `mps` metres a second: it stands,
 * walks or runs by that speed, its stride matched to it. A `pose` ({ clip, t }, from combatPose, or a folk clip) whose clip
 * the model carries takes the body, at its point, until the pose ends. Allocates nothing.
 */
export function stepCharacter(inst: CharacterInstance, dt: number, mps: number, pose: ClipPose | null = null) {
  const moving = mps > WALK_FROM_MPS;
  const k = Math.min(1, dt * BLEND_RATE);
  inst.walkWeight = toward(inst.walkWeight, moving ? 1 : 0, k);
  // The run takes over across the middle of the gap between the two speeds.
  let running = 0;
  if (inst.run && inst.runMps > inst.walkMps) {
    const u = (mps - inst.walkMps) / (inst.runMps - inst.walkMps);
    running = Math.min(1, Math.max(0, (u - 0.3) / 0.4));
  }
  inst.runWeight = toward(inst.runWeight, running, k);
  const walkS = inst.walk ? inst.walk.getClip().duration : 1;
  const runS = inst.run ? inst.run.getClip().duration : walkS;
  if (moving) {
    // One turn of the shared phase covers a stride: each gait's own length on the ground, mixed as they are.
    const stride = inst.walkMps * walkS * (1 - inst.runWeight) + (inst.runMps || inst.walkMps) * runS * inst.runWeight;
    inst.phase = (inst.phase + Math.min(4 * dt, (mps * dt) / Math.max(0.05, stride))) % 1;
  }
  const { combat, folk } = inst as { combat: Actions<string>; folk: Actions<string> };
  const wanted = pose && (combat[pose.clip] || folk[pose.clip]);
  if (wanted) {
    if (inst.taken !== wanted) {
      // From one held clip to the next (a windup into its strike) the body is already taken: no dip back to the gait.
      if (inst.taken) inst.taken.setEffectiveWeight(0);
      inst.taken = wanted;
    }
    // Just short of the end, so a clip at t = 1 holds its last pose rather than wrapping to its first.
    wanted.time = Math.min(1, Math.max(0, pose.t)) * wanted.getClip().duration * 0.999;
    inst.takenWeight = pose.clip in folk ? toward(inst.takenWeight, 1, k) : toward(inst.takenWeight, 1, Math.min(1, dt * TAKE_RATE));
  } else {
    inst.takenWeight = toward(inst.takenWeight, 0, Math.min(1, dt * RELEASE_RATE));
    if (inst.takenWeight === 0 && inst.taken) { inst.taken.setEffectiveWeight(0); inst.taken = null; }
  }
  const free = 1 - inst.takenWeight;
  if (inst.taken) inst.taken.setEffectiveWeight(inst.takenWeight);
  const gait = inst.walkWeight * free;
  if (inst.walk) { inst.walk.time = inst.phase * walkS; inst.walk.setEffectiveWeight(gait * (1 - inst.runWeight)); }
  if (inst.run) { inst.run.time = inst.phase * runS; inst.run.setEffectiveWeight(gait * inst.runWeight); }
  if (inst.idle) inst.idle.setEffectiveWeight((inst.walk ? 1 - inst.walkWeight : 1) * free);
  for (let i = 0; i < inst.moved.length; i++) inst.moved[i].bone.quaternion.copy(inst.moved[i].q);
  inst.mixer.update(dt);
  for (let i = 0; i < inst.moved.length; i++) inst.moved[i].q.copy(inst.moved[i].bone.quaternion);
}

/** The same frame for a body with recorded moves (render/recorded.ts), which reads its fight from the stamps by itself. */
export function stepRecordedCharacter(inst: CharacterInstance, recorded: Recorded, entity: Fighter | null, dt: number, mps: number, now: number, wnow: number) {
  for (let i = 0; i < inst.moved.length; i++) inst.moved[i].bone.quaternion.copy(inst.moved[i].q);
  const dead = stepRecorded(recorded, entity, dt, mps, now, wnow);
  const clip = recorded.body.clip;
  inst.takenWeight = toward(inst.takenWeight, clip && clip.name !== 'sit' ? 1 : 0, Math.min(1, dt * RELEASE_RATE)); // on a bench the head is free to turn to you
  return dead;
}

/** The same frame for what goes on six legs or eight (render/crawling.ts). `floorAt` finds its feet the ground. */
export function stepCrawlingCharacter(inst: CharacterInstance, crawling: Crawling, entity: Fighter | null, dt: number, now: number, wnow: number, floorAt: Parameters<typeof stepCrawling>[5]) {
  for (let i = 0; i < inst.moved.length; i++) inst.moved[i].bone.quaternion.copy(inst.moved[i].q);
  const dead = stepCrawling(crawling, entity, dt, now, wnow, floorAt);
  inst.takenWeight = toward(inst.takenWeight, crawling.busy ? 1 : 0, Math.min(1, dt * RELEASE_RATE));
  return dead;
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const LOOK_YAW = 1.05;
const LOOK_PITCH = 0.5;

/**
 * Turn the head and neck toward a point `to` in the body's own frame (or back, for null), eased, over the clip's pose. Beyond a
 * comfortable turn it gives up and faces ahead.
 */
export function lookAt(inst: Pick<CharacterInstance, 'look' | 'takenWeight' | 'neck' | 'head'> & { gaze?: Gaze | null }, dt: number, to: Point | null, headY = 1.4, shut = 0) {
  let yaw = 0, pitch = 0, wantYaw = 0, wantPitch = 0;
  if (to) {
    wantYaw = yaw = Math.atan2(to.x, to.z);
    wantPitch = pitch = -Math.atan2(to.y - headY, Math.hypot(to.x, to.z));
    if (Math.abs(yaw) > LOOK_YAW * 1.5) { yaw = 0; pitch = 0; }
    yaw = Math.min(LOOK_YAW, Math.max(-LOOK_YAW, yaw));
    pitch = Math.min(LOOK_PITCH, Math.max(-LOOK_PITCH, pitch));
  }
  const k = Math.min(1, dt * 5) * (1 - inst.takenWeight * 0.8);
  inst.look.yaw += (yaw - inst.look.yaw) * k;
  inst.look.pitch += (pitch - inst.look.pitch) * k;
  const w = 1 - inst.takenWeight;
  if (inst.gaze) stepGaze(inst.gaze, dt, to && Math.abs(wantYaw) < LOOK_YAW * 1.5 ? wantYaw - inst.look.yaw * w : null, wantPitch - inst.look.pitch * w, shut);
  for (const [bone, share] of [[inst.neck, 0.35], [inst.head, 0.65]] as const) {
    if (bone) bone.quaternion.premultiply(_q.setFromEuler(_e.set(inst.look.pitch * share * w, inst.look.yaw * share * w, 0)));
  }
}
