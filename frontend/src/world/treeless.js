// Ground kept clear of trees and cacti: the Hearth, the missions' sites, the pup's trail, what the pirate sea keeps bare
// and the shrines and arches. The planting near (world/treePlanting.js, in the terrain worker) and far (world/farTrees.js) both ask here, so the two never disagree.
import { hearthDistance, HEARTH_CLEAR } from './homeAnchor.js';
import { HOME_RING } from './hubLayout.js';
import { landBeforeMissions } from './heightAt.js';
import { missionTreeless } from '../missions/sites.ts';
import { riftTreeless } from '../missions/rift/site.ts';
import { onPupTrail } from '../missions/pup/where.ts';
import { seaTreeless } from '../sea/seaColumn.js';
import { besideLandmark } from './landmarks.js';

/** A shrine's plinth and an arch's feet reach 6 m from the middle; a trunk stands this much clear of the rest for its crown. */
const LANDMARK_CLEAR = 11;

export function treelessAt(noise2D, x, z) {
  const landAt = landBeforeMissions(noise2D);
  return hearthDistance(x, z) <= HEARTH_CLEAR || Math.hypot(x - HOME_RING.x, z - HOME_RING.z) < HOME_RING.level + 3 || missionTreeless(noise2D, x, z, landAt) || riftTreeless(noise2D, x, z, landAt) || seaTreeless(noise2D, x, z, landAt)
    || onPupTrail(noise2D, x, z) || besideLandmark(x, z, LANDMARK_CLEAR);
}
