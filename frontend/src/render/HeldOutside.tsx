// HeldOutside.tsx: what a body seen from outside holds. It is the player's own weapon model (render/heldItems.js), hung on
// the hand's bone, so a friend's Everfrost is Everfrost.
import { useEffect, useMemo, useState } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WAND, heldBlade } from './heldItems.js';
import { heldSky } from './heldLook.js';
import { useHeldModel } from './playerRender.jsx';
import { MAGIC } from '../theme/tokens.js';

export interface Fist { bone: THREE.Object3D; position: [number, number, number] }

// A weapon points out of the front of the fist (the bone's +Z), an axe's edge down.
const OUT: [number, number, number] = [Math.PI / 2, Math.PI / 2, 0];

/** `weapon` is read each frame and may change at any moment; anything that names no blade is the wand. `size` fits the
 *  model, made for a grown hand, to the body's own. A pair of knives fills both fists. */
export function HeldOutside({ weapon, right, left, size = 1 }: { weapon: () => unknown; right: Fist; left: Fist; size?: number }) {
  const [name, setName] = useState<unknown>(weapon);
  useFrame(() => { const w = weapon(); if (w !== name) setName(w); });
  const blade = typeof name === 'string' ? heldBlade(name) : null;
  const model = useHeldModel(blade ? blade.model : WAND.model);
  const gem = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(MAGIC.arcane).multiplyScalar(1.8) }), []);
  useEffect(() => () => gem.dispose(), [gem]);
  if (!model) return null;
  const { Held, WandGem } = model.kit;
  const k = size * (blade?.scale ?? 1);
  const inFist = (fist: Fist, mirror: number) => createPortal(
    <group name="held-outside" position={fist.position} rotation={OUT} scale={[k, k, k * mirror]}>
      <Held gltf={model.gltf} sky={heldSky().texture} shadow />
      {!blade && <WandGem material={gem} />}
    </group>, fist.bone as unknown as THREE.Scene);
  return <>{inFist(right, 1)}{blade?.pair && inFist(left, -1)}</>;
}
