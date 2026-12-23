// StructureColliders.tsx: keeps the landmarks round the player and the Hearth's buildings solid (structureColliders.js).
import { useEffect } from 'react';
import { useRapier } from '@react-three/rapier';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { BufferGeometry } from 'three';
import { me } from '../net/players.ts';
import { isCaptureMode } from '../devtest/captureMode.js';
import { getClimateSeed } from './climate.ts';
import { HUB_BUILDINGS } from './hubLayout.ts';
import { HEARTH_Y } from './homeAnchor.ts';
import { createLandmarkColliders, modelCollider } from './structureColliders.ts';

export function StructureColliders() {
  const { rapier, world } = useRapier();
  useEffect(() => {
    if (isCaptureMode()) return undefined;
    const landmarks = createLandmarkColliders(world, rapier);
    const open: { b: (typeof HUB_BUILDINGS)[number]; g: BufferGeometry }[] = [], walls: Collider[] = []; // buildings loaded and not yet solid; their colliders
    let seed = getClimateSeed();
    const look = () => {
      if (getClimateSeed() !== seed) { landmarks.clear(); seed = getClimateSeed(); }
      const p = me();
      landmarks.at(p);
      for (let i = open.length - 1; i >= 0; i--) {
        const { b, g } = open[i];
        if (Math.hypot(p.x - b.pos[0], p.z - b.pos[1]) < 3.2 && p.y < HEARTH_Y + 6) continue; // a save made inside: it closes behind them
        walls.push(modelCollider(world, rapier, g, [b.pos[0], HEARTH_Y + 0.5, b.pos[1]], b.rot || 0));
        open.splice(i, 1);
      }
    };
    const timer = setInterval(look, 250);

    let live = true;
    import('../render/HubModels.jsx').then((m) => m.hubGeometries()).then((shapes) => {
      if (!live) return;
      for (const b of HUB_BUILDINGS) {
        const g = shapes[b.kind];
        if (g) open.push({ b, g });
      }
    }, () => {}); // a building that did not load is drawn as its stand-in and stays open
    return () => {
      live = false;
      clearInterval(timer);
      landmarks.clear();
      for (const c of walls) if (world.getCollider(c.handle)) world.removeCollider(c, false);
    };
  }, [rapier, world]);
  return null;
}
