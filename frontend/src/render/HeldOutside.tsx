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
export function HeldOutside({ weapon, mark, right, left, size = 1, away }: { weapon: () => unknown; /** How often the dark has marked it (game/plus.ts). */ mark?: () => number; right: Fist; left: Fist; size?: number; /** It has left the hand, thrown. */ away?: () => boolean }) {
  const [name, setName] = useState<unknown>(weapon), [marked, setMarked] = useState(() => mark?.() ?? 0);
  useFrame(() => { const w = weapon(), m = mark?.() ?? 0; if (w !== name) setName(w); if (m !== marked) setMarked(m); });
  const blade = typeof name === 'string' ? heldBlade(name) : null;
  const model = useHeldModel(blade ? blade.model : WAND.model);
  return model && <Fists key={model.url} model={model} blade={blade} mark={marked} right={right} left={left} size={size} away={away} />;
}

type Model = NonNullable<ReturnType<typeof useHeldModel>>;
type Blade = NonNullable<ReturnType<typeof heldBlade>>;

function Fists({ model, blade, mark, right, left, size, away }: { model: Model; blade: Blade | null; mark: number; right: Fist; left: Fist; size: number; away?: () => boolean }) {
  const gem = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(MAGIC.arcane).multiplyScalar(1.8) }), []);
  useEffect(() => () => gem.dispose(), [gem]);
  const { Held, WandGem, BladeLife, lives } = model.kit, edge = useMemo(() => (blade ? edgeOf(blade) : null), [blade]);
  const k = size * (blade?.scale ?? 1);
  const held = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => { if (away) for (const g of held.current) if (g) g.visible = !away(); });
  const inFist = (fist: Fist, mirror: number) => createPortal(
    <group ref={(g) => { held.current[mirror > 0 ? 0 : 1] = g; }} name="held-outside" position={fist.position} rotation={OUT} scale={[k, k, k * mirror]}>
      <Held gltf={model.gltf} shadow />
      {blade && edge && lives(blade.slug, mark) && <BladeLife slug={blade.slug} mark={mark} edge={edge} />}
      {!blade && <WandGem material={gem} />}
    </group>, fist.bone as unknown as THREE.Scene);
  return <>{inFist(right, 1)}{blade?.pair && inFist(left, -1)}</>;
}
