// StructureColliders.jsx: keeps the landmarks round the player and the Hearth's buildings solid (structureColliders.js), and
// tells the ground index which columns the buildings fill, so a monster walks round them too.
import { useEffect } from 'react';
import { useRapier } from '@react-three/rapier';
import { me } from '../net/players.js';
import { isCaptureMode } from '../devtest/captureMode';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../ui/panels/lazyPanels.js';
import { getClimateSeed } from './climate.js';
import { HUB_BUILDINGS, HUB_FOOT_Y, outpostWalls } from './hubLayout.js';
import { createHearthColliders, createLandmarkColliders, modelCollider } from './structureColliders.js';

/** Between these heights the buildings are a wall to a body: from more than a step under their feet, so a cellar dug under one
 *  is open, to lower than every roof and higher than a body on the ground beside it. */
export const WALL_FOOT_Y = HUB_FOOT_Y - 1.5, WALL_TOP_Y = HUB_FOOT_Y + 2.5;

export function StructureColliders({ ground }) {
  const { rapier, world } = useRapier();
  useEffect(() => {
    if (isCaptureMode()) return undefined;
    ground?.setWalls(outpostWalls(), WALL_FOOT_Y, WALL_TOP_Y);
    const landmarks = createLandmarkColliders(world, rapier), hearth = createHearthColliders(world, rapier);
    const open = [], walls = []; // buildings loaded and not yet solid; their colliders
    let seed = getClimateSeed();
    const look = () => {
      if (getClimateSeed() !== seed) { landmarks.clear(); seed = getClimateSeed(); }
      const p = me();
      landmarks.at(p);
      hearth.at(p);
      for (let i = open.length - 1; i >= 0; i--) {
        const { b, g } = open[i];
        if (Math.hypot(p.x - b.pos[0], p.z - b.pos[1]) < 3.2 && p.y < HUB_FOOT_Y + 5.5) continue; // a save made inside: it closes behind them
        walls.push(modelCollider(world, rapier, g, [b.pos[0], HUB_FOOT_Y, b.pos[1]], b.rot || 0));
        open.splice(i, 1);
      }
    };
    const timer = setInterval(look, 250);

    let live = true, again = 0;
    // Asked for again as the drawn ones are (render/HubRender.jsx), or a house that came late would be drawn and not solid.
    const load = (lost) => import('../render/HubModels.jsx').then((m) => m.hubGeometries()).then((shapes) => {
      if (!live) return;
      for (const b of HUB_BUILDINGS) {
        const g = shapes[b.kind];
        if (g) open.push({ b, g }); // one that did not load is drawn as its stand-in and stays open
      }
    }, () => { if (live && lost < SLOT_RETRIES) again = setTimeout(load, SLOT_RETRY_MS * 2 ** lost, lost + 1); });
    load(0);
    return () => {
      live = false;
      clearInterval(timer);
      clearTimeout(again);
      landmarks.clear();
      hearth.clear();
      for (const c of walls) if (world.getCollider(c.handle)) world.removeCollider(c, false);
    };
  }, [rapier, world, ground]);
  return null;
}
