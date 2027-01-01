// Burning.tsx: the fire on whoever burns (the Ember Husk's crown, his shoulders and the beams in his back). Each flame has its foot on a bone and
// stands up from there whichever way the body leans, as fire does. All of them in the world are one draw, whose places the bodies write as three walks
// the scene, so that no flame is a frame behind. One light of the pool
// (lightPool.tsx) goes with whichever of them is nearest: a pack of them would leave none for the player's own spells.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Triple } from '../types/place.ts';
import { flatBonesOf } from './flatBones.ts';
import { hearthFireNodes } from './hearthFireNode.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { worldNow } from '../game/worldClock.ts';
import { turned } from '../game/starlit.ts';

/** One flame: the bone it stands on, where its foot is on the body at rest, how wide and high it burns, metres, and how bright. */
export interface Flame { on: string; at: Triple; wide: number; high: number; bright: number }
/** How they burn, how bright a light it gives and where that hangs: near a body, it would wash it out. */
interface Fire { flames: readonly Flame[]; light: number; from: Triple }
/** The same on either side of the middle. */
const both = ({ on, at: [x, y, z], ...f }: Flame): Flame[] => [{ on, at: [x, y, z], ...f }, { on: on.replace('L', 'R'), at: [-x, y, z], ...f }];
/** Whoever burns, by the name of their model. */
export const BURNS: Readonly<Record<string, Fire>> = {
  'mob-emberhusk': { light: 7, from: [0, 2.5, -0.3], flames: [
    { on: 'chest', at: [0.40, 1.60, -0.34], wide: 0.50, high: 0.78, bright: 0.9 }, { on: 'chest', at: [-0.295, 1.36, -0.42], wide: 0.38, high: 0.52, bright: 0.85 }, // the broken ends of his beams
    { on: 'head', at: [0.02, 1.62, -0.10], wide: 0.46, high: 0.56, bright: 0.8 }, { on: 'head', at: [0.09, 1.66, -0.13], wide: 0.28, high: 0.44, bright: 0.7 },
    { on: 'clav_R', at: [-0.27, 1.24, -0.05], wide: 0.32, high: 0.34, bright: 0.6 },
  ] },
  // The coal a Bonepicker has wired into its ribs.
  'mob-bonepicker': { light: 3, from: [0, 1.15, 0.55], flames: [{ on: 'chest', at: [0, 0.77, 0.02], wide: 0.28, high: 0.30, bright: 0.85 }, { on: 'chest', at: [0.02, 0.80, 0.05], wide: 0.15, high: 0.20, bright: 0.75 }] },
  // The ram that carries its fire in the bowls of its horns, from a kid with two coals on its brow.
  'creature-coalkid': { light: 1.2, from: [0, 0.9, 0.4], flames: [{ on: 'head', at: [0.11, 0.29, 0.335], wide: 0.13, high: 0.24, bright: 0.8 }, { on: 'head', at: [-0.12, 0.29, 0.33], wide: 0.13, high: 0.24, bright: 0.8 }] },
  'creature-braziram': { light: 2.5, from: [0, 1.4, 0.6], flames: both({ on: 'fireL1', at: [0.35, 0.47, 0.62], wide: 0.24, high: 0.42, bright: 0.8 }) },
  'creature-pyrehorn': { light: 6, from: [0, 2.6, 0.9], flames: both({ on: 'fireL1', at: [0.6, 1.2, 0.93], wide: 0.46, high: 0.95, bright: 0.85 }) },
  // The heat that its young one lets out between the plates of its back.
  'creature-slagrunner': { light: 2, from: [0, 1.1, 0], flames: [{ on: 'spine', at: [0, 0.05, 0], wide: 0.17, high: 0.36, bright: 0.7 }, { on: 'hips', at: [0, 0.02, -0.22], wide: 0.15, high: 0.30, bright: 0.65 }] },
  // The newt that has become a furnace, out of the chimneys on its back.
  'creature-calderox': { light: 6, from: [0, 2.4, -0.2], flames: both({ on: 'smokeL1', at: [0.32, 0.92, -0.26], wide: 0.36, high: 0.66, bright: 0.75 }) },
};

const WARM = new THREE.Color('#FF7A2A');
const FEWER = 3; // on the lowest tier: each is a sheet the card blends over what is behind it, and the first ones make the outline
const MOST = 96; // flames at once: some dozen husks, more than a night sends

/** Every flame in the world, one draw. */
function makeField() {
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, quad.getAttribute(k));
  const base = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3), puff = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  g.setAttribute('aBase', base);
  g.setAttribute('aPuff', puff);
  g.instanceCount = MOST;
  const mesh = new THREE.Mesh(g, hearthFireNodes.wildFlame());
  mesh.name = 'wild-flames';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const light = makeLightRequest();
  light.color.copy(WARM); light.distance = 11; light.decay = 1.6; light.lightsHands = false;
  return { mesh, base, puff, free: Array.from({ length: MOST }, (_, i) => i), bodies: 0, light, away: Infinity, off: () => {} };
}
let field: ReturnType<typeof makeField> | null = null;

const _at = new THREE.Vector3(), _m = new THREE.Matrix4();
/** Whether the body that carries `o`, or anything that is in, is hidden. */
function isHidden(o: THREE.Object3D) { let over = o.parent; while (over?.visible) over = over.parent; return !!over; }

/** The fire on `mesh`, a body's skinned mesh with its own bones. `lit`: how high it burns, 0 to 1 and over (it flares before a blow, and dies with it). `turn`: how far its colours
 *  are turned, radians (game/starlit.ts). `me`: how much of the body is left out before the lens, 0 to 1. */
export function Burning({ mesh, fire: { flames: all, light, from }, lit, turn = 0, me }: { mesh: THREE.SkinnedMesh; fire: Fire; lit: { readonly current: number }; turn?: number; me?: { readonly thin: number } }) {
  const scene = useThree((s) => s.scene), ref = useRef<THREE.Object3D>(null), low = useGameStore((s) => s.qualityTier === 'low');
  /** How much of the body is to be seen: its fire hangs at the scene's root, and a body that is hidden, by whomever, hides only what is under it. */
  const seen = useRef(1), goesOut = useRef(() => {});
  const flames = useMemo(() => (low ? all.slice(0, FEWER) : all), [all, low]);
  useEffect(() => {
    const f = (field ??= makeField()), o = ref.current!, { skeleton } = mesh, flat = flatBonesOf(skeleton);
    if (!f.bodies++) { scene.add(f.mesh); f.off = registerPooledLight(f.light) as () => void; }
    const mine = f.free.splice(0, flames.length), foot = flames.map(({ on, at }) => {
      const bone = Math.max(0, skeleton.bones.findIndex((b) => b.name === on));
      return { bone, at: new THREE.Vector3(...at).applyMatrix4(mesh.bindMatrix).applyMatrix4(skeleton.boneInverses[bone]) };
    });
    o.updateMatrixWorld = () => {
      const body = o.parent!.matrixWorld, tall = body.getMaxScaleOnAxis();
      // It burns as far as there is a body for it to burn on (burnAway.ts).
      const there = 1 - Math.min(1, Math.max(0, o.parent!.children.find((c) => c instanceof THREE.SkinnedMesh)?.userData.burnt ?? 0));
      seen.current = isHidden(o) ? 0 : (1 - (me?.thin ?? 0)) * there;
      mine.forEach((slot, i) => {
        const { wide, high, bright } = flames[i], { bone, at } = foot[i];
        _at.copy(at).applyMatrix4(flat ? flat.worldOf(skeleton, bone, body, _m) : skeleton.bones[bone].matrixWorld).toArray(f.base.array, slot * 3);
        const up = seen.current && Math.min(1.5, lit.current) * there;
        f.puff.array.set([(slot * 0.37) % 1 + Math.round((turn / (Math.PI * 2)) * 64), wide * tall * Math.min(1, 0.4 + up * 0.6), high * tall * up, bright * Math.min(1, up * 2) * seen.current], slot * 4);
      });
      f.base.needsUpdate = f.puff.needsUpdate = true;
    };
    const out = () => { for (const slot of mine) f.puff.array.fill(0, slot * 4, slot * 4 + 4); f.puff.needsUpdate = true; seen.current = 0; };
    goesOut.current = out;
    return () => {
      out();
      f.free.push(...mine);
      if (f.light.anchor === o) { f.light.anchor = null; f.away = Infinity; }
      if (!--f.bodies) { f.mesh.removeFromParent(); f.off(); }
    };
  }, [mesh, flames, lit, scene, turn, me]);
  useFrame(({ camera }) => {
    const f = field, o = ref.current;
    if (!f || !o) return;
    if (seen.current && isHidden(o)) goesOut.current(); // the walk that writes its flames goes round what is in something hidden (oneWalk.ts)
    if (!seen.current) { if (f.light.anchor === o) { f.light.anchor = null; f.away = Infinity; } return; }
    const away = _at.setFromMatrixPosition(o.parent!.matrixWorld).distanceToSquared(camera.position);
    if (f.light.anchor !== o && away >= f.away) return;
    if (f.light.anchor !== o) f.light.color.setRGB(...turned([WARM.r, WARM.g, WARM.b], turn));
    f.light.anchor = o; f.away = away;
    f.light.intensity = light * lit.current * seen.current * (0.9 + 0.1 * Math.sin(worldNow() * 0.013) * Math.sin(worldNow() * 0.0071));
  });
  return <object3D ref={ref} position={from} />;
}
