// LanternLights — each placed lantern (world/lanternIndex.js, the store's `lanterns`) asks the light pool for a warm
// light at its cell's centre, so a lantern-ringed outpost is lit ground at night. The pool hands its few lights
// (render/lightPool.jsx POOL_SIZE: 2 on low) to the requests nearest the camera, so a field of lanterns costs no more
// than the pool already does; the far ones still glow through the terrain's emissive pane (world/oreGlow.js).
// The list's identity changes only when a lantern is placed or mined, so this renders on those edits alone. One that another player
// set or took lights up or goes out a little later, with all the rest of theirs (net/worldSync.ts RELIT_MS).
import { memo } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { shining } from '../world/lanternIndex.ts';
import { PooledLight } from './lightPool.tsx';

/** The flame's light: the Hearth's colour, a little dimmer and a little wider, reaching most of the ward's 16 m. */
export const LANTERN_LIGHT = Object.freeze({ color: '#FFB050', intensity: 1.4, distance: 12 });

export const LanternLights = memo(function LanternLights() {
  const lanterns = useGameStore((s) => s.lanterns), waits = useGameStore((s) => s.lanternsWait);
  return shining(lanterns, waits).map((c) => (
    <PooledLight
      key={`${c.x}_${c.y}_${c.z}`}
      position={[c.x + 0.5, c.y + 0.5, c.z + 0.5]}
      color={LANTERN_LIGHT.color}
      intensity={LANTERN_LIGHT.intensity}
      distance={LANTERN_LIGHT.distance}
    />
  ));
});
