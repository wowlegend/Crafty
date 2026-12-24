// clipLayers.ts: a loaded model's clips in two layers, for a body that must strike with one part while the rest goes on. The
// loops play on the clock in a mixer, fading one into the next; a held clip (a tell, a strike, a roar) is read at the time its
// owner gives and laid over them on the bones it keys alone, so a dragon bites with its neck while its wings keep gliding. It
// takes those bones over a few frames and gives them back the same way.
import * as THREE from 'three';
import { cloneSkinned } from './cloneSkinned.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** How fast one loop fades into the next, a second; how fast a held clip takes its bones, and lets them go. */
export interface LayerRates { fade: number; take: number; give: number }
/** What plays: `loop` at `rate`, and `held`, if any, `t` seconds in. */
export interface LayerPose { loop: string; rate: number; held: string | null; t: number }

type Value = THREE.Vector3 | THREE.Quaternion;
interface Kept { value: Value; loop: Value; to: Value; turn: boolean; weight: number; on: boolean }

// The exporter samples every bone into every clip, so a held clip as loaded also pins the bones it never moves (a
// bite's wings) at rest. Each held clip is used without those tracks: a track that stays at its bone's rest value for
// the whole clip. The rest values are read from the loaded scene, which no instance poses (each poses its own copy).
const cache = new WeakMap<GLTF, Record<string, { duration: number; tracks: THREE.KeyframeTrack[] }>>();
const AT_REST = 1e-4;
function heldClipsOf(gltf: GLTF, names: readonly string[]) {
  const known = cache.get(gltf);
  if (known) return known;
  const rest: Record<string, Record<string, number[]>> = {};
  gltf.scene.traverse((o) => {
    if ((o as THREE.Bone).isBone) rest[o.name] = { position: o.position.toArray(), quaternion: o.quaternion.toArray(), scale: o.scale.toArray() };
  });
  const atRest = (track: THREE.KeyframeTrack) => {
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
  const out: Record<string, { duration: number; tracks: THREE.KeyframeTrack[] }> = {};
  for (const name of names) {
    const c = gltf.animations.find((a) => a.name === name);
    if (!c) throw new Error(`the model has no ${name} clip`);
    out[name] = { duration: c.duration, tracks: c.tracks.filter((t) => !atRest(t)) };
  }
  cache.set(gltf, out);
  return out;
}

/** One drawable copy of a model: `meshes` lists each skinned mesh with its part (body, glow). `loopNames[0]` plays first. */
export function makeLayers(gltf: GLTF, loopNames: readonly string[], heldNames: readonly string[]) {
  const heldClips = heldClipsOf(gltf, heldNames);
  const root = cloneSkinned(gltf.scene) as THREE.Group;
  const meshes: { mesh: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; part: 'glow' | 'body' }[] = [];
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push({ mesh: o as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, part: /-glow$/.test(o.name) ? 'glow' : 'body' });
  });
  const loopMixer = new THREE.AnimationMixer(root);
  const loops: Record<string, THREE.AnimationAction> = {};
  const weights: Record<string, number> = {};
  loopNames.forEach((name, i) => {
    const c = gltf.animations.find((a) => a.name === name);
    if (!c) throw new Error(`the model has no ${name} clip`);
    const a = loops[name] = loopMixer.clipAction(c);
    a.play();
    a.setEffectiveWeight(weights[name] = i === 0 ? 1 : 0);
  });
  // The bones any held clip moves, each with what the loops last gave it and how far a held clip has it.
  const kept = new Map<string, Kept>();
  const held: Record<string, { duration: number; tracks: { of: Kept; at: { evaluate(t: number): ArrayLike<number> } }[] }> = {};
  for (const name of heldNames) {
    held[name] = {
      duration: heldClips[name].duration,
      tracks: heldClips[name].tracks.map((t) => {
        const dot = t.name.lastIndexOf('.');
        const bone = root.getObjectByName(t.name.slice(0, dot))!, what = t.name.slice(dot + 1) as 'quaternion' | 'position';
        const key = `${bone.uuid}.${what}`;
        let of = kept.get(key);
        if (!of) kept.set(key, of = { value: bone[what], loop: bone[what].clone(), to: bone[what].clone(), turn: what === 'quaternion', weight: 0, on: false });
        const at = (t as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant();
        return { of, at };
      }),
    };
  }
  return { root, meshes, loopMixer, loops, weights, held, kept: [...kept.values()] };
}
export type Layers = ReturnType<typeof makeLayers>;

/**
 * Advance by `dt` world seconds to `pose`: the loops fade toward pose.loop, played at pose.rate; then pose.held, if any, is
 * read at pose.t seconds and laid over them, `atOnce` where nobody has seen it yet. A step of no time, the world held still by a blow, leaves all as it is.
 * Allocates nothing.
 */
export function stepLayers(inst: Layers, dt: number, pose: LayerPose, rates: LayerRates, atOnce = false) {
  const k = Math.min(1, dt * rates.fade);
  for (const name in inst.loops) {
    const target = name === pose.loop ? 1 : 0;
    let w = inst.weights[name] + (target - inst.weights[name]) * k;
    if (Math.abs(w - target) < 1e-3) w = target;
    inst.weights[name] = w;
    inst.loops[name].setEffectiveWeight(w);
    inst.loops[name].setEffectiveTimeScale(name === pose.loop ? pose.rate : 1);
  }
  // The mixer writes a bone only when its loops move it, so what a held clip last left there goes first.
  for (const b of inst.kept) { (b.value as THREE.Quaternion).copy(b.loop as THREE.Quaternion); b.on = false; }
  inst.loopMixer.update(dt);
  for (const b of inst.kept) (b.loop as THREE.Quaternion).copy(b.value as THREE.Quaternion);

  const next = pose.held ? inst.held[pose.held] : null;
  if (next) {
    const t = Math.min(Math.max(0, pose.t), next.duration);
    for (const { of, at } of next.tracks) { of.to.fromArray(at.evaluate(t) as number[]); of.on = true; }
  }
  for (const b of inst.kept) {
    if (atOnce) b.weight = b.on ? 1 : 0;
    else b.weight += ((b.on ? 1 : 0) - b.weight) * Math.min(1, dt * (b.on ? rates.take : rates.give));
    if (b.weight < 1e-3) { b.weight = 0; continue; }
    if (b.weight > 0.999) (b.value as THREE.Quaternion).copy(b.to as THREE.Quaternion);
    else if (b.turn) (b.value as THREE.Quaternion).slerp(b.to as THREE.Quaternion, b.weight);
    else (b.value as THREE.Vector3).lerp(b.to as THREE.Vector3, b.weight);
  }
}
