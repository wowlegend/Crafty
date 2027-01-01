// Ground kept clear of trees and cacti: the Hearth, the landmarks' walls, the missions' sites, the pup's trail, the caves' mouths and what the pirate sea keeps bare. The planting near
// (world/treePlanting.ts, in the terrain worker) and far (world/farTrees.ts) both ask here, so the two never disagree.
import { onLandmarkGround } from './landmarkGround.js';
import { outpostDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { HOME_RING } from './hubLayout.js';
import { columnSurface } from './columnSurface.ts';
import { landBeforeMissions, waveOf } from './heightAt.js';
import { missionsTreeless, trailMeets } from '../missions/ground.ts';
import { caveTreeless } from './caves/where.ts';
import { seaTreeless } from '../sea/seaColumn.ts';
import { underIce } from './icefalls.ts';
import { inWave, underWave } from './standingWave.ts';
import { bareAt, terraceNear } from './terraces.ts';
import { isFrozen, type Noise } from './worldNoise.ts';

export { trailMeets };

/** What something stands on, or is to. */
export function takenAt(noise2D: Noise, x: number, z: number) {
  const landAt = landBeforeMissions(noise2D);
  return outpostDistance(x, z) <= HEARTH_CLEAR || Math.hypot(x - HOME_RING.x, z - HOME_RING.z) < HOME_RING.level + 3 || missionsTreeless(noise2D, x, z, landAt) || seaTreeless(noise2D, x, z, landAt) || caveTreeless(noise2D, x, z) || onLandmarkGround(x, z);
}
/** Whether the ice of the wave that never fell is over the ground there. In a world from before there was one the trees on its shore stay as they were: one may have been felled, or the wave kept away. */
function iced(noise2D: Noise, x: number, z: number) {
  const wave = isFrozen(noise2D) ? waveOf(noise2D) : null;
  return wave !== null && underWave(wave, x + 0.5, z + 0.5) && inWave(wave, x + 0.5, columnSurface(noise2D, x, z).groundY + 0.5, z + 0.5);
}
/** And before a frozen waterfall, which would stand in a wood unseen, in the fields, and in the ice. */
export function treelessAt(noise2D: Noise, x: number, z: number) {
  const fields = terraceNear(noise2D, x, z);
  return (fields !== null && bareAt(noise2D, fields, x, z)) || takenAt(noise2D, x, z) || underIce(noise2D, x, z, takenAt) || iced(noise2D, x, z);
}
