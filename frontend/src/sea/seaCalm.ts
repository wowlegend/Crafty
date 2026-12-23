// seaCalm.ts — where nothing fights but what the story puts there. Asked by whatever stands a monster (systems/spawnMob.js),
// so it reads the sea's place alone and leaves the names in it (pirateSea.js) to the ship's own chunk.
import { climateNoise } from '../world/climate.js';
import { landBeforeMissions } from '../world/heightAt.js';
import { toWorld } from '../missions/sites.js';
import { onOpenSea, seaPlace } from './seaColumn.js';
import { COVE_Z } from './seaSite.js';

const COVE_CALM_M = 70;

/** Whether (x, z) is the pirate sea's own ground: its water, an island or the cove. */
export function seaCalm(x: number, z: number): boolean {
  const noise = climateNoise(), landAt = landBeforeMissions(noise);
  if (onOpenSea(noise, x, z, landAt)) return true;
  const cove = toWorld(seaPlace(noise, landAt), 0, COVE_Z);
  return Math.hypot(x - cove.x, z - cove.z) < COVE_CALM_M;
}
