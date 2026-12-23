// ward.js — the main thread's questions of a mission's stone, on the world the player is in (missions/stamp.js wardAt holds
// the rule).
import { climateNoise } from '../world/climate.js';
import { useGameStore } from '../store/useGameStore';
import { landBeforeMissions } from '../world/heightAt.js';
import { madeAt, wardAt } from './stamp.js';
import { MISSION_SITES, missionGrade, missionSites } from './sites.js';
import { pupSite } from './pup/where.ts';

/** What a mission made of the cell: 'stone', 'crack' or 'soft', or null where the ground is the world's. */
export function wardHere(x, y, z) {
  const noise = climateNoise();
  return wardAt(noise, landBeforeMissions(noise), x, y, z);
}

/** Whether a mission's stone or sand still stands in the cell at world (x, y, z): the ground's own mesh stops at a buried
 *  wall and starts again under it, so a floor looked up through one reads as open air (world/Terrain.jsx). */
export function builtAt(x, y, z) {
  const c = [Math.floor(x), Math.floor(y), Math.floor(z)];
  return wardHere(...c) !== null && useGameStore.getState().worldBlocks?.get(c.join('_')) !== 0;
}

/**
 * Whether a click with the build ray's `hit` is at a mission's own stone, bell or door and not at ground or a build: its
 * cell is one the mission carved out or built, and the player has put nothing there.
 */
export function hitsMission(hit, worldBlocks) {
  if (!hit || worldBlocks?.get(hit.targetCoords) > 0) return false;
  const noise = climateNoise();
  const made = madeAt(noise, landBeforeMissions(noise), hit.targetedX, hit.targetedY, hit.targetedZ);
  return made === 'stone' || made === 'crack' || made === 'air';
}

/** The mission that took this cell from a save older than it, by id, or null: temple stone stands there now, or ground it
 *  raised. */
export function takenByMission(x, y, z) {
  const noise = climateNoise(), landAt = landBeforeMissions(noise);
  if (wardHere(x, y, z) !== 'stone') {
    const before = landAt(x, z), now = missionGrade(noise, before, x, z, landAt);
    if (now - before <= 1 || y < before - 1 || y >= now - 0.5) return null;
  }
  const sites = sitesHere(), far = ({ id }) => Math.hypot(sites[id].x - x, sites[id].z - z);
  return MISSION_SITES.reduce((a, b) => (far(b) < far(a) ? b : a)).id;
}

let here = { noise: null, sites: null };
/** This world's mission sites by id: the ones built into the land (missions/sites.js) and the Lost Pup's trail over it. */
export function sitesHere() {
  const noise = climateNoise();
  if (here.noise !== noise) here = { noise, sites: Object.freeze({ ...missionSites(noise, landBeforeMissions(noise)), pup: pupSite(noise) }) };
  return here.sites;
}

/** The packed sand that gives way with `cell`: the cell, then every one touching it that is still sand. */
export function softCells(cell, worldBlocks) {
  const out = [cell];
  for (let dy = 1; dy >= -1; dy--) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy && !dz) continue;
        const c = { x: cell.x + dx, y: cell.y + dy, z: cell.z + dz };
        if (worldBlocks?.has(`${c.x}_${c.y}_${c.z}`)) continue;
        if (wardHere(c.x, c.y, c.z) === 'soft') out.push(c);
      }
    }
  }
  return out;
}
