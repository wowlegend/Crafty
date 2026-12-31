// Chests.tsx: the treasure chests in the world, shut (the store's treasureChestsList) and opened by this player (chestsOpened), as one model in three paints
// (scripts/art/build-building.py chest; chestShape.ts), each on the ground, or on a landmark's altar, turned its own way. What is light about them is drops/view.ts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, type Group, type Material } from 'three';
import { chestsSeen, type SeenChest } from './chestsSeen.ts';
import type { ChestKind } from './chestFind.ts';
import { worldDelta } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { TreasureChest } from '../store/story.ts';
import { altarOf, landFace } from '../world/chestSpot.ts';
import { HINGE, chestShapes, lidAt, type ChestShape } from './chestShape.ts';
import { loadPlace } from '../render/placeModels.ts';
import { untilItComes } from '../utils/askAgain.ts';
import { createPlaceNodeMaterial } from '../render/placeNodeMaterial.ts';
import { markShadowWorldChanged } from '../render/shadowSchedule.ts';
import { PooledLight } from '../render/lightPool.tsx';
import url from '../render/models/building-chest.glb?url';

/** The light on what lies round one. */
const LAMP: Readonly<Record<ChestKind, readonly [colour: string, strength: number, reach: number]>> = { oak: ['#FFC46A', 0.9, 5], iron: ['#9FD8FF', 1.3, 5.5], gold: ['#FFB23E', 2.4, 7] };
/** A lid is still after this, seconds. */
const STILL_S = 1.6;

/** Its foot and its turn. A chest's own position is a metre over the ground it was set on (drops/chestHeights.ts). */
function standing({ id, position: [x, y, z], shrineKey }: TreasureChest) {
  const altar = altarOf(shrineKey);
  if (altar) return { at: [x, altar.y, z] as const, turn: altar.yaw };
  // The land's own height where that is what it was set on; a roof, a hall's floor or a dug pit keeps the height it found.
  const land = landFace(x, z);
  return { at: [x, Math.abs(land - (y - 1)) < 1.2 ? land : y - 1, z] as const, turn: (id * 2.399) % (Math.PI * 2) };
}

function Chest({ chest, opened, shape, paint }: { chest: TreasureChest; opened: boolean; shape: ChestShape | undefined; paint: Material }) {
  const { at, turn } = standing(chest), lid = useRef<Group>(null), seen = useRef<SeenChest | null>(null), [colour, strength, reach] = LAMP[chest.kind];
  const [x, y, z] = at;
  useEffect(() => {
    const was = seen.current;
    chestsSeen.set(chest.id, seen.current = { foot: [x, y, z], turn, kind: chest.kind, open: was?.open ?? -1, age: was?.age ?? 0 });
    return () => { chestsSeen.delete(chest.id); };
  }, [chest.id, chest.kind, x, y, z, turn]);
  useFrame((_, dt) => {
    const s = seen.current;
    if (!s) return;
    const d = worldDelta(dt);
    s.age += d;
    if (!opened) return;
    const was = s.open;
    s.open = Math.max(0, s.open) + d;
    if (was > STILL_S || !lid.current) return;
    lid.current.rotation.x = lidAt(s.open);
    markShadowWorldChanged();
  });
  return (
    <group position={[...at]} rotation={[0, turn, 0]}>
      {shape && !opened && <mesh geometry={shape.shut} material={paint} castShadow receiveShadow />}
      {shape && opened && <>
        <mesh geometry={shape.box} material={paint} castShadow receiveShadow />
        <group ref={lid} position={[0, HINGE.y, HINGE.z]}><mesh position={[0, -HINGE.y, -HINGE.z]} geometry={shape.lid} material={paint} castShadow receiveShadow /></group>
      </>}
      {!opened && <PooledLight position={[0, 1.2, 0.5]} intensity={strength} distance={reach} color={colour} />}
    </group>
  );
}

export default function Chests() {
  const shut = useGameStore((s) => s.treasureChestsList), open = useGameStore((s) => s.chestsOpened);
  const [shapes, setShapes] = useState<Record<ChestKind, ChestShape> | null>(null);
  const paint = useMemo(() => createPlaceNodeMaterial({ lamps: true }), []);
  useEffect(() => {
    let live = true;
    void untilItComes(() => loadPlace(url)).then(({ near }) => { if (!live || !near) return;
      near.setAttribute('lamp', new BufferAttribute(new Float32Array(near.getAttribute('position').count * 2), 2)); // no lantern lights it: the village's own program then does for it
      setShapes(chestShapes(near)); });
    return () => { live = false; paint.dispose(); };
  }, [paint]);
  const all = [...shut.map((chest) => ({ chest, opened: false })), ...open.map((chest) => ({ chest, opened: true }))].sort((a, b) => a.chest.id - b.chest.id);
  // A chest is none of the casters Atmosphere watches, so the sun's map is drawn anew when one comes or goes.
  const key = all.map((c) => c.chest.id).join('|');
  useLayoutEffect(() => {
    markShadowWorldChanged();
    return () => markShadowWorldChanged();
  }, [key, shapes]);
  return <group name="chests">{all.map((c) => <Chest key={c.chest.id} {...c} shape={shapes?.[c.chest.kind]} paint={paint} />)}</group>;
}
