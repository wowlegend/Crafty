// LanternLights.tsx: each placed lantern asks the light pool for a warm light at its cell's middle. The pool (lightPool.tsx)
// hands its few lights to the nearest that ask, so a field of lanterns costs no more than one, and the far ones still glow by
// their pane (world/oreGlow.ts).
import { memo } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { PooledLight } from './lightPool.tsx';

/** The flame's light: the Hearth's colour, a little dimmer and a little wider, reaching most of the ward's 16 m. */
export const LANTERN_LIGHT = Object.freeze({ color: '#FFB050', intensity: 1.4, distance: 12 });

export const LanternLights = memo(function LanternLights() {
  const lanterns = useGameStore((s) => s.lanterns);
  return lanterns.map((c) => (
    <PooledLight
      key={`${c.x}_${c.y}_${c.z}`}
      position={[c.x + 0.5, c.y + 0.5, c.z + 0.5]}
      color={LANTERN_LIGHT.color}
      intensity={LANTERN_LIGHT.intensity}
      distance={LANTERN_LIGHT.distance}
    />
  ));
});
