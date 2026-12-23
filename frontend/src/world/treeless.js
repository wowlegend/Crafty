// Ground kept clear of trees and cacti: the Hearth, the landmarks' walls, the missions' sites, the pup's trail and what the pirate sea keeps bare. The planting near
// (world/treePlanting.js, in the terrain worker) and far (world/farTrees.js) both ask here, so the two never disagree.
import { onLandmarkGround } from './landmarkGround.js';
import { outpostDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { landBeforeMissions } from './heightAt.js';
import { missionTreeless } from '../missions/sites.ts';
import { riftTreeless } from '../missions/rift/site.ts';
import { onPupTrail } from '../missions/pup/where.ts';
import { seaTreeless } from '../sea/seaColumn.js';

export function treelessAt(noise2D, x, z) {
  const landAt = landBeforeMissions(noise2D);
  return outpostDistance(x, z) <= HEARTH_CLEAR || missionTreeless(noise2D, x, z, landAt) || riftTreeless(noise2D, x, z, landAt) || seaTreeless(noise2D, x, z, landAt) || onPupTrail(noise2D, x, z) || onLandmarkGround(x, z);
}
