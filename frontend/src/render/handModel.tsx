// The player's sculpted hands and what they hold (scripts/art/sculpt/cast hand_r, hand_l, sword_*, wand), drawn in the
// viewmodel by render/playerRender.tsx. A lazy chunk: it brings three's GLTFLoader and the skinned instance with it.
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cloneSkinned } from './cloneSkinned.ts';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';
import { realMaterial } from './realMaterial.ts';
import { foldFar } from './characterInstance.ts';
import { getToonGradient } from './characterStyle.ts';
import { installValueFloor } from './viewmodel.ts';
import { WAND } from './heldItems.ts';
import { heldParts, stirHeld } from './heldLook.ts';
import { worldDelta } from '../game/worldClock.ts';

// How fast the fingers take a new grip, a second.
const GRIP_RATE = 14;
const GESTURES = ['cast', 'punch', 'reach'] as const;
type Gesture = typeof GESTURES[number];
/** The ways its fingers rest: open, round a grip, and palm up under what it carries. */
type Grip = 'rest' | 'grip' | 'hold';
const isGesture = (name: string): name is Gesture => (GESTURES as readonly string[]).includes(name);

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
interface Bone { bone: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }
/** One hand's own bones and clips. `grips` loop, `gestures` are scrubbed by the attack's own clock. */
export interface HandRig {
  root: THREE.Object3D;
  arm: Record<'fore' | 'twist' | 'wrist', THREE.Object3D | null>;
  own: Bone[];
  meshes: Skinned[];
  mixer: THREE.AnimationMixer;
  grips: Partial<Record<Grip, THREE.AnimationAction>>;
  weights: Partial<Record<Grip, number>>;
  gestures: Partial<Record<Gesture, THREE.AnimationAction>>;
  /** How far a gesture has it, 0 to 1, and which. */
  gesture: number;
  playing: THREE.AnimationAction | null;
  step(dt: number, grip: Grip, gesture?: Gesture | null, t?: number): void;
  aim(elbow: THREE.Vector3, weight: number): void;
}

// A lit map keeps more of its own shape than a flat paint, so it needs less light held up in the dark.
const REAL_FLOOR = 0.26;

/** What a carved thing is drawn with: its own baked maps, or paint where the file has none; both never go black at night. */
const surface = (mesh: Skinned | undefined): THREE.Material => (mesh?.material?.normalMap
  ? installValueFloor(realMaterial(mesh.material), REAL_FLOOR)
  : installValueFloor(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient() })));

export function makeHand(gltf: GLTF): HandRig {
  const root = cloneSkinned(gltf.scene);
  const meshes: Skinned[] = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o as Skinned); });
  for (const m of meshes) m.removeFromParent();
  const mixer = new THREE.AnimationMixer(root);
  const grips: HandRig['grips'] = {};
  const weights: HandRig['weights'] = {};
  const gestures: HandRig['gestures'] = {};
  for (const c of gltf.animations) {
    const a = mixer.clipAction(c);
    a.play();
    a.setEffectiveWeight(0);
    if (isGesture(c.name)) { a.paused = true; gestures[c.name] = a; } else { grips[c.name as Grip] = a; weights[c.name as Grip] = c.name === 'rest' ? 1 : 0; }
  }
  const arm: HandRig['arm'] = { fore: null, twist: null, wrist: null };
  // The mixer writes a bone only when its clip's value changes, so what aimForearm moved is put back before each step.
  for (const n of ['fore', 'twist', 'wrist'] as const) arm[n] = root.getObjectByName(n) || null;
  const own = Object.values(arm).filter((bone) => bone !== null).map((bone) => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone() }));
  return { root, arm, own, meshes, mixer, grips, weights, gestures, gesture: 0, playing: null, step(dt, grip, gesture, t) { stepHand(this, dt, grip, gesture, t); }, aim(elbow, weight) { aimForearm(this, elbow, weight); } };
}

/** `dt` world seconds of a hand: its fingers close toward `grip`, or play `gesture` at `t` (0 to 1) while it lasts. */
export function stepHand(hand: HandRig, dt: number, grip: Grip, gesture: Gesture | null = null, t = 0) {
  const k = 1 - Math.exp(-dt * GRIP_RATE);
  const act = gesture ? hand.gestures[gesture] : null;
  if (act) {
    if (hand.playing && hand.playing !== act) hand.playing.setEffectiveWeight(0);
    hand.playing = act;
    act.time = Math.min(1, Math.max(0, t)) * act.getClip().duration * 0.999;
    hand.gesture += (1 - hand.gesture) * (1 - Math.exp(-dt * 40));
  } else {
    hand.gesture *= 1 - k;
  }
  if (hand.playing) hand.playing.setEffectiveWeight(hand.gesture);
  for (const name in hand.grips) {
    const g = name as Grip, was = hand.weights[g] ?? 0, w = was + ((g === grip ? 1 : 0) - was) * k;
    hand.weights[g] = w;
    hand.grips[g]!.setEffectiveWeight(w * (1 - hand.gesture));
  }
  for (const o of hand.own) { o.bone.quaternion.copy(o.q); o.bone.position.copy(o.p); }
  hand.mixer.update(dt);
  for (const o of hand.own) { o.q.copy(o.bone.quaternion); o.p.copy(o.bone.position); }
}

const _d = new THREE.Vector3();
const _a = new THREE.Vector3();
const _p = new THREE.Vector3();
const _wrist = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
const _full = new THREE.Quaternion();
const BACK = new THREE.Vector3(0, 0, 1);
// As far as a wrist bends off the straight.
const WRIST_MAX = 1.25;

/**
 * Turn the forearm toward `elbow` (in the hand's own frame) by share `weight`, over the clip's pose, the hand itself
 * staying as it is: the wrist gives. Call it after the step.
 */
export function aimForearm(hand: HandRig, elbow: THREE.Vector3, weight: number) {
  const { fore, twist, wrist } = hand.arm;
  if (!fore || !twist || !wrist || !(weight > 0.001)) return;
  // The hand's turn and place before, in the root's frame.
  _wrist.copy(fore.quaternion).multiply(twist.quaternion).multiply(wrist.quaternion);
  _p.copy(wrist.position).applyQuaternion(_turn.copy(fore.quaternion).multiply(twist.quaternion)).add(_a.copy(twist.position).applyQuaternion(fore.quaternion)).add(fore.position);
  _a.copy(BACK).applyQuaternion(fore.quaternion);
  _d.copy(elbow).sub(fore.position).normalize();
  const off = _d.angleTo(BACK);
  if (off > WRIST_MAX) _d.lerp(BACK, 1 - WRIST_MAX / off).normalize();
  _full.setFromUnitVectors(_a, _d);
  _turn.identity().slerp(_full, weight);
  fore.quaternion.premultiply(_turn);
  _turn.copy(fore.quaternion).multiply(twist.quaternion);
  wrist.quaternion.copy(_turn).invert().multiply(_wrist);
  fore.position.copy(_p).sub(_a.copy(wrist.position).applyQuaternion(_turn)).sub(_d.copy(twist.position).applyQuaternion(fore.quaternion));
}

/** A hand from its glTF. `core` is the ember stone's material (render/viewmodel.js), `onHand` gets the hand to step. */
export const Hand = React.memo(({ gltf, core, onHand }: { gltf: GLTF; core: THREE.Material; onHand: (hand: HandRig | null) => void }) => {
  const hand = useMemo(() => makeHand(gltf), [gltf]);
  const mat = useMemo(() => surface(hand.meshes.find((m) => !/-glow$/.test(m.name))), [hand]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => { onHand(hand); return () => onHand(null); }, [hand, onHand]);
  return (
    <group name="hand-model">
      <primitive object={hand.root} />
      {hand.meshes.map((m) => {
        const glow = /-glow$/.test(m.name);
        return (
          <skinnedMesh
            key={m.name}
            name={m.name}
            geometry={m.geometry}
            skeleton={m.skeleton}
            material={glow ? core : mat}
            frustumCulled={false}
            onUpdate={(o) => o.bind(m.skeleton, m.bindMatrix)}
          />
        );
      })}
    </group>
  );
});

/** Whatever the hand holds, as it was forged (scripts/art/forge): its parts in their own baked materials, the loose ones
 *  adrift and its light alive (render/heldLook.js). */
export const Held = React.memo(({ gltf, sky = null, shadow = false }: { gltf: GLTF; sky?: THREE.Texture | null; shadow?: boolean }) => {
  const held = useMemo(() => heldParts(gltf, { sky }), [gltf, sky]);
  const root = useRef<THREE.Group>(null);
  const clock = useRef(0);
  useEffect(() => () => { for (const p of held.parts) p.material.dispose(); }, [held]);
  useFrame((_, delta) => {
    if (!held.alive || !root.current) return;
    clock.current += worldDelta(delta);
    stirHeld(held, root.current.children, clock.current);
  });
  return (
    <group ref={root}>
      {held.parts.map((p) => (
        <mesh key={p.key} name={p.key} geometry={p.geometry} material={p.material} position={held.at[p.node] ?? ORIGIN} renderOrder={p.order} frustumCulled={false} castShadow={shadow && p.kind === 'paint'} />
      ))}
    </group>
  );
});
const ORIGIN = [0, 0, 0] as const;

let _gem: THREE.OctahedronGeometry | null = null;
/** The wand's gem: one cut stone, in the active spell's colour. */
export const WandGem = ({ material }: { material: THREE.Material }) => {
  _gem ||= new THREE.OctahedronGeometry(WAND.gemRadius, 1);
  return <mesh name="wand-gem" position={WAND.gem} geometry={_gem} material={material} />;
};

const loads = new Map<string, Promise<GLTF>>();
/** The glTF at `url`, loaded once for the session. A failed load is not kept, so the next hand tries again. */
export function loadHeldModel(url: string): Promise<GLTF> {
  let load = loads.get(url);
  if (!load) {
    loads.set(url, load = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then(foldFar).catch((err) => { loads.delete(url); throw err; }));
  }
  return load;
}
