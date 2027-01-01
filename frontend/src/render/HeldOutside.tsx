// HeldOutside.tsx: what a body seen from outside holds. It is the player's own weapon model (render/heldItems.ts), hung on
// the hand's bone, so a friend's Everfrost is Everfrost.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WAND, edgeOf, heldBlade } from './heldItems.js';
import { useHeldModel } from './playerRender.jsx';
import { MAGIC } from '../theme/tokens.js';

interface Fist { bone: THREE.Object3D; position: [number, number, number] }

// A weapon points out of the front of the fist (the bone's +Z), an axe's edge down.
const OUT: [number, number, number] = [Math.PI / 2, Math.PI / 2, 0];

/** `weapon` is read each frame and may change at any moment; anything that names no blade is the wand. `size` fits the
 *  model, made for a grown hand, to the body's own. A pair of knives fills both fists. */
export function HeldOutside({ weapon, right, left, size = 1, away }: { weapon: () => unknown; right: Fist; left: Fist; size?: number; /** It has left the hand, thrown. */ away?: () => boolean }) {
  const [name, setName] = useState<unknown>(weapon);
  useFrame(() => { const w = weapon(); if (w !== name) setName(w); });
  const blade = typeof name === 'string' ? heldBlade(name) : null;
  const model = useHeldModel(blade ? blade.model : WAND.model);
  return model && <Fists key={model.url} model={model} blade={blade} right={right} left={left} size={size} away={away} />;
}

type Model = NonNullable<ReturnType<typeof useHeldModel>>;
type Blade = NonNullable<ReturnType<typeof heldBlade>>;

function Fists({ model, blade, right, left, size, away }: { model: Model; blade: Blade | null; right: Fist; left: Fist; size: number; away?: () => boolean }) {
  const gem = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(MAGIC.arcane).multiplyScalar(1.8) }), []);
  useEffect(() => () => gem.dispose(), [gem]);
  const { Held, WandGem, BladeLife, LIVES } = model.kit, edge = useMemo(() => (blade ? edgeOf(blade) : null), [blade]);
  const k = size * (blade?.scale ?? 1);
  const held = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => { if (away) for (const g of held.current) if (g) g.visible = !away(); });
  const inFist = (fist: Fist, mirror: number) => createPortal(
    <group ref={(g) => { held.current[mirror > 0 ? 0 : 1] = g; }} name="held-outside" position={fist.position} rotation={OUT} scale={[k, k, k * mirror]}>
      <Held gltf={model.gltf} shadow />
      {blade?.slug && edge && LIVES[blade.slug] && <BladeLife slug={blade.slug} edge={edge} />}
      {!blade && <WandGem material={gem} />}
    </group>, fist.bone as unknown as THREE.Scene);
  return <>{inFist(right, 1)}{blade?.pair && inFist(left, -1)}</>;
}
