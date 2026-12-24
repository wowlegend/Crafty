// HeldOutside.tsx: what a body seen from outside holds. It is the player's own weapon model (render/heldItems.js), hung on
// the hand's bone, so a friend's Everfrost is Everfrost.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WAND, heldBlade } from './heldItems.js';
import { heldSky } from './heldLook.js';
import { useHeldModel } from './playerRender.jsx';
import { useWebGPUCanvas } from './webgpuCanvas.js';
import { useShadersBuilt } from './useShadersBuilt.js';
import { MAGIC } from '../theme/tokens.js';

export interface Fist { bone: THREE.Object3D; position: [number, number, number] }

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
  const gem = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(MAGIC.arcane).multiplyScalar(1.8) }), []);
  useEffect(() => () => gem.dispose(), [gem]);
  // Both fists hang under the body's first bone: their shaders are built there before either is drawn.
  const bones = useMemo(() => {
    let root = right.bone;
    while ((root.parent as THREE.Bone | null)?.isBone) root = root.parent!;
    return { current: root };
  }, [right.bone]);
  const built = useShadersBuilt(bones, model.url, null, model.gltf);
  const { Held, WandGem } = model.kit;
  // Under WebGPU the scene's own light is the sky (render/skyLightNode.ts); a painted one beside it would light the blade twice.
  const sky = useWebGPUCanvas() ? null : heldSky().texture;
  const k = size * (blade?.scale ?? 1);
  const held = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => { if (away) for (const g of held.current) if (g) g.visible = built && !away(); });
  const inFist = (fist: Fist, mirror: number) => createPortal(
    <group ref={(g) => { held.current[mirror > 0 ? 0 : 1] = g; }} name="held-outside" visible={built} position={fist.position} rotation={OUT} scale={[k, k, k * mirror]}>
      <Held gltf={model.gltf} sky={sky} shadow />
      {!blade && <WandGem material={gem} />}
    </group>, fist.bone as unknown as THREE.Scene);
  return <>{inFist(right, 1)}{blade?.pair && inFist(left, -1)}</>;
}
