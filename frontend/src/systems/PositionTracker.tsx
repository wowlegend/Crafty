import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { playerPoint } from '../game/playerPoint.ts';

// PositionTracker -- throttled (200ms) camera->store playerPosition mirror (returns null, no render ->
// pixel-irrelevant). Extracted VERBATIM from Components.jsx (v6 de-monolith A3, the first Components
// slice); behavior unchanged. The giant Player useFrame loop stays in Components.jsx (GLI risk to split).
export const PositionTracker = React.memo(function PositionTrackerRender() {
  const { camera } = useThree();
  const lastUpdate = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (camera && now - lastUpdate.current > 200) {
      lastUpdate.current = now;
      // The body's eye (game/playerPoint.js), not the camera, which a beast form holds behind the body.
      const p = playerPoint(camera.position);
      useGameStore.getState().setPlayerPosition({
        x: Math.round(p.x),
        y: Math.round(p.y),
        z: Math.round(p.z)
      });
    }
  });
  return null;
});
