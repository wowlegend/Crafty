// Chests.tsx: the treasure chests lying in the world (the store's treasureChestsList), as one oak-and-iron model
// (scripts/art/build-building.py chest), each on the ground, or on a landmark's altar, turned its own way.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { BufferAttribute, type BufferGeometry } from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import type { GameState } from '../store/gameState.ts';
import { altarOf, landFace } from '../world/chestSpot.ts';
import { loadPlace } from './placeModels.ts';
import { untilItComes } from '../utils/askAgain.ts';
import { createPlaceNodeMaterial } from './placeNodeMaterial.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';
import { PooledLight } from './lightPool.tsx';
import url from './models/building-chest.glb?url';

type Chest = GameState['treasureChestsList'][number];

/** Its foot and its turn. A chest's own position is a metre over the ground it was set on (drops/chestHeights.ts). */
function standing({ id, position: [x, y, z], shrineKey }: Chest) {
  const altar = altarOf(shrineKey);
  if (altar) return { at: [x, altar.y, z] as const, turn: altar.yaw };
  // The land's own height where that is what it was set on; a roof, a hall's floor or a dug pit keeps the height it found.
  const land = landFace(x, z);
  return { at: [x, Math.abs(land - (y - 1)) < 1.2 ? land : y - 1, z] as const, turn: (id * 2.399) % (Math.PI * 2) };
}

export default function Chests() {
  const chests = useGameStore((s) => s.treasureChestsList);
  const [shape, setShape] = useState<BufferGeometry | null>(null);
  const paint = useMemo(() => createPlaceNodeMaterial({ lamps: true }), []);
  useEffect(() => {
    let live = true;
    void untilItComes(() => loadPlace(url)).then(({ near }) => { if (!live || !near) return;
      near.setAttribute('lamp', new BufferAttribute(new Float32Array(near.getAttribute('position').count * 2), 2)); // no lantern lights it: the village's own program then does for it
      setShape(near); });
    return () => { live = false; paint.dispose(); };
  }, [paint]);
  // A chest is none of the casters Atmosphere watches, so the sun's map is drawn anew when one comes or goes.
  const key = (chests || []).map((c) => c.id).join('|');
  useLayoutEffect(() => {
    markShadowWorldChanged();
    return () => markShadowWorldChanged();
  }, [key, shape]);
  return (
    <group name="chests">
      {(chests || []).map((c) => {
        const { at, turn } = standing(c);
        return (
          <group key={c.id} position={at} rotation={[0, turn, 0]}>
            {shape && <mesh geometry={shape} material={paint} castShadow receiveShadow />}
            <PooledLight position={[0, 1.2, 0.5]} intensity={0.9} distance={5} color="#FFC46A" />
          </group>
        );
      })}
    </group>
  );
}
