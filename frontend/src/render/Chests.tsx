// Chests.tsx: the treasure chests lying in the world (the store's treasureChestsList), as one oak-and-iron model
// (scripts/art/build-building.py chest), each on the ground, or on a landmark's altar, turned its own way.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { BufferGeometry } from 'three';
import { useGameStore } from '../store/useGameStore';
import type { GameState } from '../store/gameState.ts';
import { isCaptureMode } from '../devtest/captureMode';
import { landmarkAt } from '../world/shrines.js';
import { landmarkStanding } from '../world/landmarkField.js';
import { LANDMARK_DESIGNS } from '../world/landmarkDesigns.js';
import { surfaceBlockAt } from '../world/climate.js';
import { loadPlace } from './placeModels.js';
import { makePlaceMaterial } from './placeMaterial.js';
import { markShadowWorldChanged } from './shadowSchedule.js';
import { PooledLight } from './lightPool.jsx';
import url from './models/building-chest.glb?url';

type Chest = GameState['treasureChestsList'][number];

/** Its foot and its turn. A chest's own position is a metre over the ground it was set on (game/captureRest.ts). */
function standing({ id, position: [x, y, z], shrineKey }: Chest) {
  const [cx, cz] = shrineKey ? shrineKey.split('_').map(Number) : [];
  const site = shrineKey ? landmarkAt(cx, cz) : null;
  if (site) {
    const s = landmarkStanding(site) as { kind: keyof typeof LANDMARK_DESIGNS; y: number; yaw: number };
    return { at: [x, s.y + LANDMARK_DESIGNS[s.kind].altar, z] as const, turn: s.yaw };
  }
  // The land's own height where that is what it was set on; a roof, a hall's floor or a dug pit keeps the height it found.
  const land = surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;
  return { at: [x, Math.abs(land - (y - 1)) < 1.2 ? land : y - 1, z] as const, turn: (id * 2.399) % (Math.PI * 2) };
}

export default function Chests() {
  const chests = useGameStore((s) => s.treasureChestsList);
  const [shape, setShape] = useState<BufferGeometry | null>(null);
  const paint = useMemo(() => makePlaceMaterial({ lamps: true, loose: true }), []);
  useEffect(() => {
    let live = true;
    loadPlace(url).then(({ near }: Record<string, BufferGeometry>) => { if (live) setShape(paint.prepare(near)); }, (err) => console.warn('[chests] the model did not load', err));
    return () => { live = false; paint.material.dispose(); };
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
            {shape && <mesh geometry={shape} material={paint.material} castShadow receiveShadow />}
            {!isCaptureMode() && <PooledLight position={[0, 1.2, 0.5]} intensity={0.9} distance={5} color="#FFC46A" />}
          </group>
        );
      })}
    </group>
  );
}
