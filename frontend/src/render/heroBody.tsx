// heroBody.tsx: what a player is made of, friend and self. A sculpted hero (scripts/art/sculpt/cast/hero_*.py), one piece of their
// clothes woven white and dyed here in the player's own colour. All heroes share one skeleton (human.py PEOPLE['hero']), so every
// recorded move fits each; until the moves are here, and at a ship's wheel, the puppet of Friends.tsx poses it.
import React, { useEffect, useRef, useState } from 'react';
import { eyesOf, stepGaze } from './gaze.ts';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cloneSkinned } from './cloneSkinned.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { characterModel, fetchHero, loadCharacterModel } from './characterModels.js';
import { drawAs } from './characterInstance.js';
import { stanceOf } from '../motion/stance.ts';
import { Cloak, type CloakSpec } from './cloak.ts';
import { Stow } from './stow.ts';
import { makeSprings, stepSprings } from './springBones.js';
import { MobRealMaterial } from './MobRealMaterial.jsx';
import { skyLevel } from './skyLight.js';
import { HeldOutside } from './HeldOutside.tsx';
import spellblade from './models/hero-spellblade.glb?url';
import warden from './models/hero-warden.glb?url';
import wayfinder from './models/hero-wayfinder.glb?url';
import { HEROES, type HeroId } from '../game/heroes.ts';
import { plainNumbers } from '../utils/plainNumbers.ts';

const MODELS: Readonly<Record<HeroId, string>> = { warden, wayfinder, spellblade };

/** The puppet's joints, three numbers of a pose each: a turn yaw (y) outside pitch (x) outside roll (z), with the arms and
 *  legs hanging straight down at 0. Pitching a limb by -x swings it forward. */
const JOINTS = ['hips', 'spine', 'head', 'armL', 'foreL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'legR', 'shinR', 'cape', 'hem', 'cap'] as const;
type Joint = typeof JOINTS[number];
export const BONES = Object.freeze(Object.fromEntries(JOINTS.map((n, i) => [n, i]))) as Readonly<Record<Joint, number>>;

/** The sculpted body's own measures, m: its hip joints over its soles, and the two lengths of its leg. */
export const HIP_M = 0.915, SHIN_M = 0.51, THIGH_M = HIP_M - SHIN_M;
const HIPS_OVER_HIP_M = 0.04;

/** Whether the body of `hero` can be drawn. */
export const heroHere = (hero: number) => !!characterModel(MODELS[HEROES[hero].id]);
/** The hero `hero` (game/heroes.ts), or null while it loads. */
export function useHero(hero: number): GLTF | null {
  const url = MODELS[HEROES[hero].id];
  const [gltf, setGltf] = useState<GLTF | null>(() => characterModel(url)?.gltf ?? null);
  useEffect(() => {
    let on = true;
    loadCharacterModel(url, fetchHero).then((m: { gltf: GLTF } | null) => { if (on && m) setGltf(m.gltf); });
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
  const { numbers: n, from, step, one } = plainNumbers(cloth);
  for (let i = 0, o = from; i < cloth.count; i++, o += step) {
    const k = 1 - n[o + 3] / one; // what may be dyed has no alpha
    rgb[i * 3] = (n[o] / one) * (1 + (c.r - 1) * k); rgb[i * 3 + 1] = (n[o + 1] / one) * (1 + (c.g - 1) * k); rgb[i * 3 + 2] = (n[o + 2] / one) * (1 + (c.b - 1) * k);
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
const FIST = 1.3, EASY = 0.45; // how far a finger's joint is bent round a shaft, and when it holds nothing
const NONE = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp;

const EYES_OVER_HEAD_M = 0.07;

/** Where a friend's body has every joint of the sculpted one, and how the puppet's pose turns them. */
export function makeHero(gltf: GLTF, colour: string) {
  const root = cloneSkinned(gltf.scene) as THREE.Group;
  stanceOf(root); // before the puppet's pose moves its hips
  const skins: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh); });
  const skin = skins[0];
  skin.removeFromParent();
  const bone = (name: string) => root.getObjectByName(name) as THREE.Bone;
  const { fists, springs: loose, cloak: cut } = gltf.scene.userData as { fists: Record<'L' | 'R', Grip>; springs?: [string, number, number, number][]; cloak?: CloakSpec };

  // The sculpted arm stands off from the body, a leg a little; `hang` is what brings each of its lengths straight down.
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
    // Fingers shut about the shaft, the thumb over them.
    const along = bone(`fing0_${s}`).position.clone().normalize(), up = z.clone().addScaledVector(along, -z.dot(along)).normalize(), side = s === 'L' ? 1 : -1;
    const palm = new THREE.Vector3().crossVectors(up, along).multiplyScalar(side), thumb = up.clone().multiplyScalar(0.6).addScaledVector(along, 0.8).cross(palm).normalize();
    const fingers = [bone(`fing0_${s}`), bone(`fing1_${s}`)], over = bone(`thumb_${s}`), about = up.multiplyScalar(side);
    const shut = (by: number) => { for (const f of fingers) f.quaternion.setFromAxisAngle(about, by); over.quaternion.setFromAxisAngle(thumb, 0.1 + 0.35 * Math.max(0, by)); };
    // The puppet holds a blade square to its forearm; this hand holds it leaning toward the fingers by `tilt`.
    const held = z.clone().applyQuaternion(hangFore);
    return { upper, fore, hand, fist, grip, shut, hangUpper, hangFore, backFore: hangFore.clone().invert(), backUpper: hangUpper.clone().invert(), tilt: Math.atan2(-held.y, held.z) };
  };
  const L = arm('L'), R = arm('R');
  const hips = bone('hips'), spine = bone('spine'), spine2 = bone('spine2'), chest = bone('chest'), neck = bone('neck'), head = bone('head');
  const legs = (['L', 'R'] as const).map((s) => {
    const thigh = bone(`thigh_${s}`), shin = bone(`shin_${s}`), foot = bone(`foot_${s}`);
    const hangThigh = new THREE.Quaternion().setFromUnitVectors(_v.copy(shin.position).normalize(), DOWN), hangShin = new THREE.Quaternion().setFromUnitVectors(_v.copy(foot.position).normalize(), DOWN);
    return { thigh, shin, foot, hangThigh, hangShin, backThigh: hangThigh.clone().invert(), backShin: hangShin.clone().invert(), at: BONES[`leg${s}`], knee: BONES[`shin${s}`] };
  });
  const springs = makeSprings(root, loose), cloak = cut ? new Cloak(root, cut) : null, hung = (cut?.columns ?? []).flat().map(bone), stow = new Stow(root, chest, R.fist, L.fist), gaze = eyesOf(root);

  const turn = (p: Float32Array, j: number, out: THREE.Quaternion, x = 0) => out.setFromEuler(_e.set(p[j * 3] + x, p[j * 3 + 1], p[j * 3 + 2]));

  return {
    root, skeleton: skin.skeleton, geometry: dye(skin.geometry, colour), like: skin.material as THREE.MeshStandardMaterial,
    glow: 0.8 / Math.max(0.05, gltf.scene.userData.glow || 1),
    fistR: R.fist, fistL: L.fist, palm: L.grip, stow,
    /** What the frame says of it: seen from afar, whitened by a blow, dimmed while its player is away. */
    far: false, flash: 0, light: 1,
    /** What their eyes do: kept on what is ahead while they are busy, or on `watch`, a place in the world; and how far shut, 0 to 1. */
    intent: false, watch: null as THREE.Vector3 | null, shut: 0,

    /** Shuts both hands on a rod, the left one as far as `left`, 0 to 1. */
    clasp(left: number) { R.shut(FIST); if (left > 0.05) L.shut(EASY + (FIST - EASY) * left); },

    /** After the body is posed: hair and cloth follow through, `dt` seconds of its own time on. */
    loose(dt: number) {
      for (const s of springs) s.bone.quaternion.identity();
      for (const b of hung) b.quaternion.identity();
      if (gaze) {
        // Where the head was a frame ago is near enough.
        const to = this.watch && head.worldToLocal(_v.copy(this.watch)), side = to ? Math.atan2(to.x, to.z) : 9;
        if (to && Math.abs(side) < 0.9) stepGaze(gaze, dt, side, -Math.atan2(to.y - EYES_OVER_HEAD_M, Math.hypot(to.x, to.z)), this.shut);
        else stepGaze(gaze, dt, this.intent ? 0 : null, 0, this.shut);
      }
      root.updateWorldMatrix(true, true);
      stepSprings(springs, dt);
      cloak?.step(dt);
    },

    /** Take the puppet's `pose` with the hips at (x, y, z) over the soles. `open`: how far the free hand is open, 0 to 1. */
    pose(p: Float32Array, x: number, y: number, z: number, open: number) {
      hips.position.set(x, y + HIPS_OVER_HIP_M, z);
      turn(p, BONES.hips, hips.quaternion);
      // One turn of the puppet's is shared along the back, and along the neck.
      turn(p, BONES.spine, _q);
      spine.quaternion.copy(NONE).slerp(_q, 0.3);
      spine2.quaternion.copy(NONE).slerp(_q, 0.3);
      chest.quaternion.copy(NONE).slerp(_q, 0.4);
      turn(p, BONES.head, _q);
      neck.quaternion.copy(NONE).slerp(_q, 0.35);
      head.quaternion.copy(NONE).slerp(_q, 0.65);
      turn(p, BONES.armL, L.upper.quaternion).multiply(L.hangUpper);
      turn(p, BONES.armR, R.upper.quaternion).multiply(R.hangUpper);
      turn(p, BONES.foreL, L.fore.quaternion).premultiply(L.backUpper).multiply(L.hangFore);
      turn(p, BONES.foreR, R.fore.quaternion).premultiply(R.backUpper).multiply(R.hangFore);
      turn(p, BONES.handR, R.hand.quaternion, -R.tilt).premultiply(R.backFore).multiply(R.hangFore);
      for (const { thigh, shin, foot, at, knee, hangThigh, hangShin, backThigh, backShin } of legs) {
        turn(p, at, thigh.quaternion).multiply(hangThigh);
        turn(p, knee, shin.quaternion).premultiply(backThigh).multiply(hangShin);
        // The sole stays level with the ground till the heel leaves it behind, and the toes lead a step.
        const lean = p[at * 3] + p[knee * 3];
        foot.quaternion.setFromEuler(_e.set(-clamp(lean, -0.7, 0.55), 0, 0)).premultiply(backShin);
      }
      R.shut(FIST);
      L.shut(EASY * (1 - 1.4 * open));
    },
  };
}
export type Hero = ReturnType<typeof makeHero>;

/** Hair and cloth follow through. */
export const stepLoose = (hero: Hero, dt: number) => hero.loose(dt);

const SKY = 0.42; // the sky's share of the light on it, as every sculpted body's (render/CharacterBody.jsx)
const EDGE = 0.3;
/** The light on a hero this frame. Their edge is lit more than any other body's: they are what the picture is about, and must stand out from dark grass. */
export function lightHero(material: THREE.Material | THREE.Material[]) {
  const m = material as Rimmed, sky = Math.min(1, skyLevel.value), dark = 1 - sky;
  m.envMapIntensity = Math.max(0.3, skyLevel.value) * SKY;
  // By day the edge takes the cloth's own colour; the darker it is, the more of it is the moon's, or the hero is a hole in the night.
  m.userData.rim.uRimOwn.value = 1 - dark * 0.8;
  m.userData.rim.uRimStrength.value = EDGE * Math.max(0.3, skyLevel.value) + dark * 1.1;
}
const HELD_SIZE = 1.15; // held things are made for the first-person hands; a hero's fists are a little larger than life
const _identity = new THREE.Matrix4();
type Rimmed = THREE.MeshStandardMaterial & { userData: { rim: Record<'uFlash' | 'uRimOwn' | 'uRimStrength', { value: number }> } };

/** The body `hero` in the world, with the weapon that `weapon()` names in its fists (none given, they are empty). */
export function HeroBody({ hero, weapon, away }: { hero: Hero; weapon?: () => unknown; /** Something else is in the hands. */ away?: () => boolean }) {
  const { geometry } = hero;
  const body = useRef<THREE.SkinnedMesh>(null);
  useFrame(() => {
    const m = body.current!.material as Rimmed;
    lightHero(m);
    m.userData.rim.uFlash.value = hero.flash;
    m.color.setScalar(hero.light);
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
      {weapon && <HeldOutside weapon={weapon} away={away} size={HELD_SIZE} right={{ bone: hero.fistR, position: [0, 0, 0] }} left={{ bone: hero.fistL, position: [0, 0, 0] }} />}
    </>
  );
}
