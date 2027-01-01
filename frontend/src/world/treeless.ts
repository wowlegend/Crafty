// Ground kept clear of trees and cacti: the Hearth, the landmarks' walls, the missions' sites, the pup's trail, the caves' mouths and what the pirate sea keeps bare. The planting near
// (world/treePlanting.ts, in the terrain worker) and far (world/farTrees.ts) both ask here, so the two never disagree.
import { onLandmarkGround } from './landmarkGround.js';
import { outpostDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { HOME_RING } from './hubLayout.js';
import { landBeforeMissions } from './heightAt.js';
import { missionsTreeless } from '../missions/ground.ts';
import { caveTreeless } from './caves/where.ts';
import { seaTreeless } from '../sea/seaColumn.ts';
import { underIce } from './icefalls.ts';
import { bareAt, terraceNear } from './terraces.ts';
import type { Noise } from './worldNoise.ts';

/** What something stands on, or is to. */
export function takenAt(noise2D: Noise, x: number, z: number) {
  const landAt = landBeforeMissions(noise2D);
  return outpostDistance(x, z) <= HEARTH_CLEAR || Math.hypot(x - HOME_RING.x, z - HOME_RING.z) < HOME_RING.level + 3 || missionsTreeless(noise2D, x, z, landAt) || seaTreeless(noise2D, x, z, landAt) || caveTreeless(noise2D, x, z) || onLandmarkGround(x, z);
}
/** And before a frozen waterfall, which would stand in a wood unseen, and in the fields. */
export function treelessAt(noise2D: Noise, x: number, z: number) {
  const fields = terraceNear(noise2D, x, z);
  return (fields !== null && bareAt(noise2D, fields, x, z)) || takenAt(noise2D, x, z) || underIce(noise2D, x, z, takenAt);
}
