// The player's sculpted hands and what they hold (scripts/art/sculpt/cast hand_r, hand_l, sword_*, wand), drawn in the
// viewmodel by render/playerRender.jsx. A lazy chunk: it brings three's GLTFLoader and the skinned instance with it.
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { realMaterial } from './realMaterial.js';
import { foldFar } from './characterInstance.js';
import { getToonGradient } from './characterStyle.js';
import { installValueFloor } from './viewmodel.js';
import { WAND } from './heldItems.js';
import { heldParts, stirHeld } from './heldLook.js';
import { worldDelta } from '../game/worldClock.js';

// How fast the fingers take a new grip, a second.
const GRIP_RATE = 14;
const GESTURES = ['cast', 'punch', 'reach'];

// A lit map keeps more of its own shape than a flat paint, so it needs less light held up in the dark.
const REAL_FLOOR = 0.26;

/** What a carved thing is drawn with: its own baked maps, or paint where the file has none; both never go black at night. */
const surface = (mesh) => (mesh?.material?.normalMap
  ? installValueFloor(realMaterial(mesh.material), REAL_FLOOR)
  : installValueFloor(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient() })));

/** One hand's own bones and clips. `grips` loop, `gestures` are scrubbed by the attack's own clock. */
export function makeHand(gltf) {
  const root = cloneSkinned(gltf.scene);
  const meshes = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  for (const m of meshes) m.removeFromParent();
  const mixer = new THREE.AnimationMixer(root);
  const grips = {};
  const weights = {};
  const gestures = {};
  for (const c of gltf.animations) {
    const a = mixer.clipAction(c);
    a.play();
    a.setEffectiveWeight(0);
    if (GESTURES.includes(c.name)) { a.paused = true; gestures[c.name] = a; } else { grips[c.name] = a; weights[c.name] = c.name === 'rest' ? 1 : 0; }
  }
  const arm = {};
  // The mixer writes a bone only when its clip's value changes, so what aimForearm moved is put back before each step.
  for (const n of ['fore', 'twist', 'wrist']) arm[n] = root.getObjectByName(n) || null;
  const own = Object.values(arm).filter(Boolean).map((bone) => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone() }));
  return { root, arm, own, meshes, mixer, grips, weights, gestures, gesture: 0, playing: null, step(dt, grip, gesture, t) { stepHand(this, dt, grip, gesture, t); }, aim(elbow, weight) { aimForearm(this, elbow, weight); } };
}

/** `dt` world seconds of a hand: its fingers close toward `grip`, or play `gesture` at `t` (0 to 1) while it lasts. */
export function stepHand(hand, dt, grip, gesture = null, t = 0) {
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
    hand.weights[name] += ((name === grip ? 1 : 0) - hand.weights[name]) * k;
    hand.grips[name].setEffectiveWeight(hand.weights[name] * (1 - hand.gesture));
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
export function aimForearm(hand, elbow, weight) {
  const { fore, twist, wrist } = hand.arm;
  if (!fore || !(weight > 0.001)) return;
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
export const Hand = React.memo(({ gltf, core, onHand }) => {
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
export const Held = React.memo(({ gltf, sky = null, shadow = false }) => {
  const held = useMemo(() => heldParts(gltf, { sky }), [gltf, sky]);
  const root = useRef();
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
const ORIGIN = Object.freeze([0, 0, 0]);

let _gem = null;
/** The wand's gem: one cut stone, in the active spell's colour. */
export const WandGem = ({ material }) => {
  _gem ||= new THREE.OctahedronGeometry(WAND.gemRadius, 1);
  return <mesh name="wand-gem" position={WAND.gem} geometry={_gem} material={material} />;
};

const loads = new Map();
/** The glTF at `url`, loaded once for the session. A failed load is not kept, so the next hand tries again. */
export function loadHeldModel(url) {
  if (!loads.has(url)) {
    loads.set(url, new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then(foldFar).catch((err) => { loads.delete(url); throw err; }));
  }
  return loads.get(url);
}
