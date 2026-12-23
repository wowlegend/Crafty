// Ground kept clear of trees and cacti: the Hearth, the missions' sites and the pup's trail. The planting near
// (world/treePlanting.js, in the terrain worker) and far (world/farTrees.js) both ask here, so the two never disagree.
import { hearthDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { landBeforeMissions } from './heightAt.js';
import { missionTreeless } from '../missions/sites.js';
import { onPupTrail } from '../missions/pup/where.ts';

export const treelessAt = (noise2D, x, z) => hearthDistance(x, z) <= HEARTH_CLEAR
  || missionTreeless(noise2D, x, z, landBeforeMissions(noise2D)) || onPupTrail(noise2D, x, z);
