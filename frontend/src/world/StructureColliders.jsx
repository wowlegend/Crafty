// StructureColliders.jsx: keeps the landmarks round the player and the Hearth's buildings solid (structureColliders.js), and
// tells the ground index which columns the buildings fill, so a monster walks round them too.
import { useEffect } from 'react';
import { useRapier } from '@react-three/rapier';
import { me } from '../net/players.js';
import { isCaptureMode } from '../devtest/captureMode';
import { getClimateSeed } from './climate.js';
import { HUB_BUILDINGS, HUB_FOOT_Y, outpostWalls } from './hubLayout.js';
import { HEARTH_SOLIDS, createLandmarkColliders, hearthColliders, modelCollider, within } from './structureColliders.js';

/** Lower than every building's roof, and higher than a body on the ground beside one. */
const WALL_TOP_Y = HUB_FOOT_Y + 2.5;
/** A new player begins a metre from the lodge's corner: it is shut unless they stand in it. */
const LODGE_ROOM_M = 0.5;

export function StructureColliders({ ground }) {
  const { rapier, world } = useRapier();
  useEffect(() => {
    if (isCaptureMode()) return undefined;
    ground?.setWalls(outpostWalls(), WALL_TOP_Y);
    const landmarks = createLandmarkColliders(world, rapier);
    const open = [], walls = []; // buildings loaded and not yet solid; their colliders
    let hearthOpen = true;
    let seed = getClimateSeed();
    const look = () => {
      if (getClimateSeed() !== seed) { landmarks.clear(); seed = getClimateSeed(); }
      const p = me();
      landmarks.at(p);
      if (hearthOpen && !HEARTH_SOLIDS.some((b) => within(b, p, LODGE_ROOM_M))) {
        walls.push(...hearthColliders(world, rapier));
        hearthOpen = false;
      }
      for (let i = open.length - 1; i >= 0; i--) {
        const { b, g } = open[i];
        if (Math.hypot(p.x - b.pos[0], p.z - b.pos[1]) < 3.2 && p.y < HUB_FOOT_Y + 5.5) continue; // a save made inside: it closes behind them
        walls.push(modelCollider(world, rapier, g, [b.pos[0], HUB_FOOT_Y, b.pos[1]], b.rot || 0));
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
  }, [rapier, world, ground]);
  return null;
}
