// The Shadow Dragon's loaded model as a drawable instance (render/DragonBody.jsx): its own bones, and its clips in two
// layers. The loops (idle, walk, glide, flap, hover) play on the clock in a mixer, fading one into the next; a held clip (a
// tell, a strike, the flinch, the stagger, the death) is read at the fight's own time and laid over them on the bones it keys
// alone, so the dragon can bite with its neck while its wings keep gliding. It takes those bones over a few frames and gives
// them back the same way: a dragon that was gliding does not jump to where a windup starts.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export const DRAGON_LOOPS = Object.freeze(['idle', 'walk', 'glide', 'flap', 'hover']);
export const DRAGON_HELD = Object.freeze(['windup_bite', 'bite', 'windup_breath', 'breath', 'roar', 'hit', 'stagger', 'death']);
// How fast one loop fades into the next, a second: about a third of a second.
const FADE_RATE = 3;
// How fast a held clip takes its bones, and lets them go, a second.
const TAKE_RATE = 16;
const GIVE_RATE = 7;

// The exporter samples every bone into every clip, so a held clip as loaded also pins the bones it never moves (a
// bite's wings) at rest. Each held clip is used without those tracks: a track that stays at its bone's rest value for
// the whole clip. The rest values are read from the loaded scene, which no instance poses (each poses its own copy).
const heldCache = new WeakMap();
const AT_REST = 1e-4;
function heldClipsOf(gltf) {
  let out = heldCache.get(gltf);
  if (out) return out;
  const rest = {};
  gltf.scene.traverse((o) => {
    if (o.isBone) rest[o.name] = { position: o.position.toArray(), quaternion: o.quaternion.toArray(), scale: o.scale.toArray() };
  });
  const atRest = (track) => {
    const dot = track.name.lastIndexOf('.');
    const r = rest[track.name.slice(0, dot)]?.[track.name.slice(dot + 1)];
    if (!r) return false;
    const n = r.length;
    const v = track.values;
    for (let i = 0; i < v.length; i += n) {
      if (n === 4) {
        // q and -q are one rotation.
        if (1 - Math.abs(v[i] * r[0] + v[i + 1] * r[1] + v[i + 2] * r[2] + v[i + 3] * r[3]) > AT_REST) return false;
      } else {
        for (let k = 0; k < n; k++) if (Math.abs(v[i + k] - r[k]) > AT_REST) return false;
      }
    }
    return true;
  };
  out = {};
  for (const name of DRAGON_HELD) {
    const c = gltf.animations.find((a) => a.name === name);
    if (c) out[name] = { duration: c.duration, tracks: c.tracks.filter((t) => !atRest(t)) };
  }
  heldCache.set(gltf, out);
  return out;
}

/** One drawable copy of the dragon model: `meshes` lists each skinned mesh with its part (body, glow). */
export function makeDragonInstance(gltf) {
  const heldClips = heldClipsOf(gltf);
  const root = cloneSkinned(gltf.scene);
  const meshes = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    meshes.push({ mesh: o, part: /-glow$/.test(o.name) ? 'glow' : 'body' });
  });
  const clip = (name) => {
    const c = gltf.animations.find((a) => a.name === name);
    if (!c) throw new Error(`dragon model has no ${name} clip`);
    return c;
  };
  const loopMixer = new THREE.AnimationMixer(root);
  const loops = {};
  const weights = {};
  for (const name of DRAGON_LOOPS) {
    const a = loopMixer.clipAction(clip(name));
    a.play();
    weights[name] = name === 'idle' ? 1 : 0;
    a.setEffectiveWeight(weights[name]);
    loops[name] = a;
  }
  // The bones any held clip moves, each with what the loops last gave it and how far a held clip has it.
  const kept = new Map();
  const held = {};
  for (const name of DRAGON_HELD) {
    if (!heldClips[name]) throw new Error(`dragon model has no ${name} clip`);
    held[name] = {
      duration: heldClips[name].duration,
      tracks: heldClips[name].tracks.map((t) => {
        const dot = t.name.lastIndexOf('.');
        const bone = root.getObjectByName(t.name.slice(0, dot)), what = t.name.slice(dot + 1);
        const key = `${bone.uuid}.${what}`;
        if (!kept.has(key)) kept.set(key, { value: bone[what], loop: bone[what].clone(), to: bone[what].clone(), turn: what === 'quaternion', weight: 0, on: false });
        return { of: kept.get(key), at: t.createInterpolant() };
      }),
    };
  }
  return { root, meshes, loopMixer, loops, weights, held, kept: [...kept.values()] };
}

/**
 * Advance an instance by `dt` world seconds to `pose` (render/dragonPose.js): the loops fade toward pose.loop, played at
 * pose.rate; then pose.held, if any, is read at pose.t seconds and laid over them. A step of no time takes
 * its pose at once. Allocates nothing.
 */
export function stepDragonBody(inst, dt, pose) {
  const k = Math.min(1, dt * FADE_RATE);
  for (const name of DRAGON_LOOPS) {
    const target = name === pose.loop ? 1 : 0;
    let w = inst.weights[name] + (target - inst.weights[name]) * k;
    if (Math.abs(w - target) < 1e-3) w = target;
    inst.weights[name] = w;
    inst.loops[name].setEffectiveWeight(w);
    inst.loops[name].setEffectiveTimeScale(name === pose.loop ? pose.rate : 1);
  }
  // The mixer writes a bone only when its loops move it, so what a held clip last left there goes first.
  for (const k of inst.kept) { k.value.copy(k.loop); k.on = false; }
  inst.loopMixer.update(dt);
  for (const k of inst.kept) k.loop.copy(k.value);

  const next = pose.held ? inst.held[pose.held] : null;
  if (next) {
    const t = Math.min(Math.max(0, pose.t), next.duration);
    for (const { of, at } of next.tracks) { of.to.fromArray(at.evaluate(t)); of.on = true; }
  }
  for (const k of inst.kept) {
    if (dt === 0) k.weight = k.on ? 1 : 0;
    else k.weight += ((k.on ? 1 : 0) - k.weight) * Math.min(1, dt * (k.on ? TAKE_RATE : GIVE_RATE));
    if (k.weight < 1e-3) { k.weight = 0; continue; }
    if (k.weight > 0.999) k.value.copy(k.to);
    else if (k.turn) k.value.slerp(k.to, k.weight);
    else k.value.lerp(k.to, k.weight);
  }
}
