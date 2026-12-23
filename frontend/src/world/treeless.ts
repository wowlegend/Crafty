// Ground kept clear of trees and cacti: the Hearth, the landmarks' walls, the missions' sites, the pup's trail and what the pirate sea keeps bare. The planting near
// (world/treePlanting.js, in the terrain worker) and far (world/farTreeTiles.ts) both ask here, so the two never disagree.
import { onLandmarkGround } from './landmarkGround.js';
import { outpostDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { HOME_RING } from './hubLayout.js';
import { landBeforeMissions } from './heightAt.js';
import { missionTreeless } from '../missions/sites.ts';
import { riftTreeless } from '../missions/rift/site.ts';
import { onPupTrail } from '../missions/pup/where.ts';
import { seaTreeless } from '../sea/seaColumn.ts';
import type { Noise } from './worldNoise.ts';

export function treelessAt(noise2D: Noise, x: number, z: number) {
  const landAt = landBeforeMissions(noise2D);
  return outpostDistance(x, z) <= HEARTH_CLEAR || Math.hypot(x - HOME_RING.x, z - HOME_RING.z) < HOME_RING.level + 3 || missionTreeless(noise2D, x, z, landAt) || riftTreeless(noise2D, x, z, landAt) || seaTreeless(noise2D, x, z, landAt) || onPupTrail(noise2D, x, z) || onLandmarkGround(x, z);
}
