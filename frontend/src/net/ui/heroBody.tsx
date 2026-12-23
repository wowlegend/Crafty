// heroBody.tsx: what a friend is made of. A sculpted traveller (scripts/art/sculpt/cast/_hero.py) with one of four heads,
// its clothes woven white and dyed here in the friend's colour, posed each frame by the puppet that Friends.jsx moves.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cloneSkinned } from '../../render/cloneSkinned.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { characterModel, loadCharacterModel } from '../../render/characterModels.js';
import { drawAs } from '../../render/characterInstance.js';
import { Stow } from './stow.ts';
import { makeSprings, stepSprings } from '../../render/springBones.js';
import { MobRealMaterial } from '../../render/MobRealMaterial.jsx';
import { skyLevel } from '../../render/skyLight.js';
import { HeldOutside } from '../../render/HeldOutside.tsx';
import { MAGIC } from '../../theme/tokens.js';
import heroA from '../../render/models/hero-a.glb?url';
import heroB from '../../render/models/hero-b.glb?url';
import heroC from '../../render/models/hero-c.glb?url';
import heroD from '../../render/models/hero-d.glb?url';

const HEROES = [heroA, heroB, heroC, heroD];
export const LOOKS = HEROES.length;

/** The puppet's joints, three numbers of a pose each: a turn yaw (y) outside pitch (x) outside roll (z), with the arms and
 *  legs hanging straight down at 0. Pitching a limb by -x swings it forward. */
const JOINTS = ['hips', 'spine', 'head', 'armL', 'foreL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'legR', 'shinR', 'cape', 'hem', 'cap'] as const;
type Joint = typeof JOINTS[number];
export const BONES = Object.freeze(Object.fromEntries(JOINTS.map((n, i) => [n, i]))) as Readonly<Record<Joint, number>>;

/** The sculpted body's own measures, m: its hip joints over its soles, and the two lengths of its leg. */
const SIZE = 1.6 / 1.505; // cast/_hero.py EYE_M
export const HIP_M = 0.77 * SIZE, SHIN_M = 0.445 * SIZE, THIGH_M = HIP_M - SHIN_M;
const HIPS_OVER_HIP_M = 0.03 * SIZE;

/** The hero with the look `look`, or null while it loads. */
export function useHero(look: number): GLTF | null {
  const url = HEROES[look % LOOKS];
  const [gltf, setGltf] = useState<GLTF | null>(() => characterModel(url)?.gltf ?? null);
  useEffect(() => {
    let on = true;
    loadCharacterModel(url).then((m: { gltf: GLTF } | null) => { if (on && m) setGltf(m.gltf); });
    return () => { on = false; };
  }, [url]);
  return gltf;
}

// A body's geometry in one colour: every attribute is the model's own but the dye. Kept for the page's life, so a friend
// who drops and rejoins is drawn again at no cost; eight colours by four heads bound it.
const dyed = new Map<string, THREE.BufferGeometry>();
function dye(of: THREE.BufferGeometry, colour: string): THREE.BufferGeometry {
  const key = `${of.uuid}|${colour}`;
  let g = dyed.get(key);
  if (g) return g;
  g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(of.attributes)) if (name !== 'color') g.setAttribute(name, a);
  g.setIndex(of.index);
  g.userData.ranges = of.userData.ranges;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6);
  drawAs(g, 'near');
  const cloth = of.getAttribute('color'), c = new THREE.Color(colour), rgb = new Float32Array(cloth.count * 3);
  for (let i = 0; i < cloth.count; i++) {
    const k = 1 - cloth.getW(i); // what may be dyed has no alpha
    rgb[i * 3] = 1 + (c.r - 1) * k; rgb[i * 3 + 1] = 1 + (c.g - 1) * k; rgb[i * 3 + 2] = 1 + (c.b - 1) * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  dyed.set(key, g);
  return g;
}

interface Grip { shaft: number[]; edge: number[] }
const DOWN = new THREE.Vector3(0, -1, 0);
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const NONE = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp;

/** Where a friend's body has every joint of the sculpted one, and how the puppet's pose turns them. */
export function makeHero(gltf: GLTF, colour: string) {
  const root = cloneSkinned(gltf.scene) as THREE.Group;
  const skins: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh); });
  const skin = skins[0];
  skin.removeFromParent();
  const bone = (name: string) => root.getObjectByName(name) as THREE.Bone;
  const { fists, springs: loose } = gltf.scene.userData as { fists: Record<'L' | 'R', Grip>; springs: [string, number, number, number][] };

  // The sculpted arm stands off from the body; `hang` is what brings each of its lengths straight down.
  const arm = (s: 'L' | 'R') => {
    const upper = bone(`arm_${s}`), fore = bone(`fore_${s}`), hand = bone(`hand_${s}`), grip = bone(`grip_${s}`);
    const hangUpper = new THREE.Quaternion().setFromUnitVectors(_v.copy(fore.position).normalize(), DOWN);
    const hangFore = new THREE.Quaternion().setFromUnitVectors(_v.copy(hand.position).normalize(), DOWN);
    // What the fist holds: its length out of the front of the fist (+Z), its edge toward the fingers (-Y).
    const fist = new THREE.Object3D();
    const z = new THREE.Vector3(...fists[s].shaft as [number, number, number]).normalize();
    const y = new THREE.Vector3(...fists[s].edge as [number, number, number]).negate().normalize();
    fist.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
    fist.name = `fist${s}`;
    grip.add(fist);
    // The puppet holds a blade square to its forearm; this hand holds it leaning toward the fingers by `tilt`.
    const held = z.clone().applyQuaternion(hangFore);
    return { upper, fore, hand, fist, hangUpper, hangFore, backFore: hangFore.clone().invert(), backUpper: hangUpper.clone().invert(), tilt: Math.atan2(-held.y, held.z) };
  };
  const L = arm('L'), R = arm('R');
  const hips = bone('hips'), spine = bone('spine'), chest = bone('chest'), neck = bone('neck'), head = bone('head');
  const legs = (['L', 'R'] as const).map((s) => ({ thigh: bone(`thigh_${s}`), shin: bone(`shin_${s}`), foot: bone(`foot_${s}`), at: BONES[`leg${s}`], knee: BONES[`shin${s}`] }));
  const cape = bone('cape'), hems = [bone('cape1_L'), bone('cape1_R')], fingers = [bone('fing0'), bone('fing1')];
  const springs = makeSprings(root, loose), stow = new Stow(root, chest, R.fist, L.fist);

  const turn = (p: Float32Array, j: number, out: THREE.Quaternion, x = 0) => out.setFromEuler(_e.set(p[j * 3] + x, p[j * 3 + 1], p[j * 3 + 2]));

  return {
    root, springs, skeleton: skin.skeleton, geometry: dye(skin.geometry, colour), like: skin.material as THREE.MeshStandardMaterial,
    glow: 0.8 / Math.max(0.05, gltf.scene.userData.glow || 1),
    fistR: R.fist, fistL: L.fist, palm: fingers[0], stow,
    /** What the frame says of it: seen from afar, whitened by a blow, dimmed while its player is away. */
    far: false, flash: 0, light: 1,

    /** Before a recorded pose is laid on it: hair and cloth back where they were made, the free hand open so far, or shut so far on a shaft. */
    ready(open: number, shut = 0) {
      for (const s of springs) s.bone.quaternion.identity();
      for (const f of fingers) f.quaternion.setFromAxisAngle(_z, 0.75 * open - 0.35 - 0.4 * shut);
    },

    /** Take the puppet's `pose` with the hips at (x, y, z) over the soles. `open`: how far the free hand is open, 0 to 1. */
    pose(p: Float32Array, x: number, y: number, z: number, open: number) {
      for (const s of springs) s.bone.quaternion.identity();
      hips.position.set(x, y + HIPS_OVER_HIP_M, z);
      turn(p, BONES.hips, hips.quaternion);
      // One turn of the puppet's is shared along the back, and along the neck.
      turn(p, BONES.spine, _q);
      spine.quaternion.copy(NONE).slerp(_q, 0.45);
      chest.quaternion.copy(NONE).slerp(_q, 0.55);
      turn(p, BONES.head, _q);
      neck.quaternion.copy(NONE).slerp(_q, 0.35);
      head.quaternion.copy(NONE).slerp(_q, 0.65);
      turn(p, BONES.armL, L.upper.quaternion).multiply(L.hangUpper);
      turn(p, BONES.armR, R.upper.quaternion).multiply(R.hangUpper);
      turn(p, BONES.foreL, L.fore.quaternion).premultiply(L.backUpper).multiply(L.hangFore);
      turn(p, BONES.foreR, R.fore.quaternion).premultiply(R.backUpper).multiply(R.hangFore);
      turn(p, BONES.handR, R.hand.quaternion, -R.tilt).premultiply(R.backFore).multiply(R.hangFore);
      for (const { thigh, shin, foot, at, knee } of legs) {
        turn(p, at, thigh.quaternion);
        turn(p, knee, shin.quaternion);
        // The sole stays level with the ground till the heel leaves it behind, and the toes lead a step.
        const lean = p[at * 3] + p[knee * 3];
        foot.quaternion.setFromEuler(_e.set(-clamp(lean, -0.7, 0.55), 0, 0));
      }
      cape.quaternion.setFromEuler(_e.set(p[BONES.cape * 3] * 0.8, 0, p[BONES.cape * 3 + 2]));
      for (const h of hems) h.quaternion.setFromEuler(_e.set(p[BONES.hem * 3] * 0.8, 0, 0));
      const curl = 0.35 - 0.75 * open;
      for (const f of fingers) f.quaternion.setFromAxisAngle(_z, -curl);
    },
  };
}
export type Hero = ReturnType<typeof makeHero>;

/** Hair, scarf and cape follow through. */
export function stepLoose(hero: Hero, dt: number) {
  hero.root.updateWorldMatrix(true, false);
  stepSprings(hero.springs, dt);
}

const SKY = 0.42; // the sky's share of the light on it, as every sculpted body's (render/CharacterBody.jsx)
const HELD_SIZE = 1.15; // held things are made for the first-person hands; a traveller's fists are a little larger than life
const _identity = new THREE.Matrix4();
type Rimmed = THREE.MeshStandardMaterial & { userData: { rim: { uFlash: { value: number } } } };

/** The body `hero` in the world, with the weapon that `weapon()` names in its fists (none given, they are empty), and in the free hand, while `charged()`,
 *  the void magic it has drawn. */
export function HeroBody({ hero, weapon, charged }: { hero: Hero; weapon?: () => unknown; charged?: () => boolean }) {
  const { geometry } = hero;
  const body = useRef<THREE.SkinnedMesh>(null), magic = useRef<THREE.Mesh>(null);
  const arcane = useMemo(() => new THREE.Color(MAGIC.arcane).multiplyScalar(1.6), []);
  useFrame(() => {
    const m = body.current!.material as Rimmed;
    m.envMapIntensity = skyLevel.value * SKY;
    m.userData.rim.uFlash.value = hero.flash;
    m.color.setScalar(hero.light);
    magic.current!.visible = charged?.() ?? false;
  });
  return (
    <>
      <primitive object={hero.root} />
      <skinnedMesh ref={body} name="friend-body" geometry={geometry} skeleton={hero.skeleton} castShadow receiveShadow
        onBeforeRender={() => drawAs(geometry, hero.far ? 'far' : 'near')}
        onBeforeShadow={() => drawAs(geometry, 'far')}
        onUpdate={(m) => m.bind(hero.skeleton, _identity)}>
        <MobRealMaterial like={hero.like} vertexColors emissiveIntensity={hero.glow} />
      </skinnedMesh>
      {weapon && <HeldOutside weapon={weapon} size={HELD_SIZE} right={{ bone: hero.fistR, position: [0, 0, 0] }} left={{ bone: hero.fistL, position: [0, 0, 0] }} />}
      {createPortal(
        <mesh ref={magic} name="friend-held" position={[0, -0.1, 0]} visible={false}>
          <icosahedronGeometry args={[0.09, 1]} />
          <meshBasicMaterial color={arcane} toneMapped={false} />
        </mesh>, hero.palm as unknown as THREE.Scene)}
    </>
  );
}
