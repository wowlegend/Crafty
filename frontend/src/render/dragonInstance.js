// The Shadow Dragon's loaded model as a drawable instance (render/DragonBody.jsx): its own bones, and its clips in two
// layers. The loops (idle, walk, glide, flap, hover) play on the clock in one mixer, fading one into the next; a held
// clip (a tell, a strike, the flinch, the stagger, the death) is scrubbed in a second mixer that runs after it and writes
// only the bones that clip keys, so the dragon can bite with its neck while its wings keep gliding. A held clip that
// ends is stopped, not weighted to 0: a three AnimationMixer blends a binding below full weight toward the bone's rest
// value, which would undo the loop under it.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export const DRAGON_LOOPS = Object.freeze(['idle', 'walk', 'glide', 'flap', 'hover']);
export const DRAGON_HELD = Object.freeze(['windup_bite', 'bite', 'windup_breath', 'breath', 'roar', 'hit', 'stagger', 'death']);
// How fast one loop fades into the next, a second: about a third of a second.
const FADE_RATE = 3;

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
    if (c) out[name] = new THREE.AnimationClip(c.name, c.duration, c.tracks.filter((t) => !atRest(t)));
  }
  heldCache.set(gltf, out);
  return out;
}

/** One drawable copy of the dragon model: `meshes` lists each skinned mesh with its part (body, face, glow). */
export function makeDragonInstance(gltf) {
  const heldClips = heldClipsOf(gltf);
  const root = cloneSkinned(gltf.scene);
  const meshes = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const part = /-face$/.test(o.name) ? 'face' : /-glow$/.test(o.name) ? 'glow' : 'body';
    meshes.push({ mesh: o, part });
  });
  const clip = (name) => {
    const c = gltf.animations.find((a) => a.name === name);
    if (!c) throw new Error(`dragon model has no ${name} clip`);
    return c;
  };
  const loopMixer = new THREE.AnimationMixer(root);
  const heldMixer = new THREE.AnimationMixer(root);
  const loops = {};
  const weights = {};
  for (const name of DRAGON_LOOPS) {
    const a = loopMixer.clipAction(clip(name));
    a.play();
    weights[name] = name === 'idle' ? 1 : 0;
    a.setEffectiveWeight(weights[name]);
    loops[name] = a;
  }
  const held = {};
  for (const name of DRAGON_HELD) {
    if (!heldClips[name]) throw new Error(`dragon model has no ${name} clip`);
    const a = heldMixer.clipAction(heldClips[name]);
    a.clampWhenFinished = true;
    a.setLoop(THREE.LoopOnce, 1);
    held[name] = a;
  }
  return { root, meshes, loopMixer, heldMixer, loops, weights, held, holding: null };
}

/**
 * Advance an instance by `dt` world seconds to `pose` (render/dragonPose.js): the loops fade toward pose.loop, played at
 * pose.rate; then pose.held, if any, is set to pose.t seconds and written over them. Allocates nothing.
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
  inst.loopMixer.update(dt);

  const next = pose.held ? inst.held[pose.held] : null;
  if (inst.holding && inst.holding !== next) inst.holding.stop();
  if (next) {
    if (inst.holding !== next) { next.reset(); next.play(); next.paused = true; }
    // Just short of the end, so a clip held at its length shows its last pose rather than wrapping to its first.
    next.time = Math.min(Math.max(0, pose.t), next.getClip().duration * 0.999);
    inst.heldMixer.update(0);
  }
  inst.holding = next;
}
