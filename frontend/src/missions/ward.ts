// ward.ts — the main thread's questions of a mission's stone, on the world the player is in (missions/stamp.ts wardAt holds
// the rule).
import { climateNoise, surfaceBlockAt } from '../world/climate.js';
import { useGameStore } from '../store/useGameStore';
import { landBeforeMissions } from '../world/heightAt.js';
import { madeAt, wardAt } from './stamp.ts';
import { MISSION_SITES, missionGrade, missionSites } from './sites.ts';
import { pupSite } from './pup/where.ts';
import { mapsSite } from './maps/where.ts';
import { riftSite } from './rift/site.ts';
import { roadOn } from './lanterns/on.ts';
import { roadSite } from './lanterns/site.ts';
import { giantSite } from './giant/where.ts';
import type { Noise2D } from './pup/trail.ts';
import type { BuildHit, PlacedBlocks, Placed, Ward } from './types.ts';
import type { Point } from '../types/place.ts';

/** What a mission made of the cell, or null where the ground is the world's. */
export function wardHere(x: number, y: number, z: number): Ward | null {
  const noise = climateNoise();
  return wardAt(noise, landBeforeMissions(noise), x, y, z);
}

/** Whether a mission's stone or sand still stands in the cell at world (x, y, z): the ground's own mesh stops at a buried
 *  wall and starts again under it, so a floor looked up through one reads as open air (world/Terrain.tsx). */
export function builtAt(x: number, y: number, z: number): boolean {
  const c: [x: number, y: number, z: number] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  return wardHere(...c) !== null && useGameStore.getState().worldBlocks?.get(c.join('_')) !== 0;
}

/**
 * Whether a click with the build ray's `hit` is at a mission's own stone, bell or door and not at ground or a build: its
 * cell is one the mission carved out or built, and the player has put nothing there.
 */
export function hitsMission(hit: BuildHit, worldBlocks: PlacedBlocks | null | undefined): boolean {
  if (!hit || (worldBlocks?.get(hit.targetCoords) ?? 0) > 0) return false;
  const noise = climateNoise();
  const made = madeAt(noise, landBeforeMissions(noise), hit.targetedX, hit.targetedY, hit.targetedZ);
  return made === 'stone' || made === 'crack' || made === 'air';
}

/** The mission that took this cell from a save older than it, by id, or null: temple stone stands there now, or ground it
 *  raised. */
export function takenByMission(x: number, y: number, z: number): string | null {
  const noise = climateNoise(), landAt = landBeforeMissions(noise);
  if (wardHere(x, y, z) !== 'stone') {
    const before = landAt(x, z), now = missionGrade(noise, before, x, z, landAt);
    if (now - before <= 1 || y < before - 1 || y >= now - 0.5) return null;
  }
  const sites = sitesHere();
  const far = ({ id }: { id: string }) => { const s = sites[id]; return s ? Math.hypot(s.x - x, s.z - z) : Infinity; };
  return MISSION_SITES.reduce((a, b) => (far(b) < far(a) ? b : a)).id;
}

let here: { noise: Noise2D | null; sites: Readonly<Record<string, Placed | null>> } = { noise: null, sites: {} };
/** This world's mission sites by id: the ones built into the land (missions/sites.ts), the Lost Pup's trail over it, the pirate sea, the Rift and the giant's island. */
export function sitesHere() {
  const noise = climateNoise();
  if (here.noise !== noise) {
    const rift = riftSite(noise, landBeforeMissions(noise));
    here = { noise, sites: Object.freeze({ ...missionSites(noise, landBeforeMissions(noise)), pup: pupSite(noise), maps: mapsSite(), rift, giant: giantSite(noise), ...(roadOn && { lanterns: roadSite((x, z) => surfaceBlockAt(x, z).surfaceY, rift) }) }) };
  }
  return here.sites;
}

/** The packed sand that gives way with `cell`: the cell, then every one touching it that is still sand. */
export function softCells(cell: Point, worldBlocks: PlacedBlocks | null | undefined): Point[] {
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
