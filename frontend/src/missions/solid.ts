// solid.ts: what of a mission is solid and no part of the land (furniture, bars, doors) stands with its scene (scene.tsx), seconds after the ground
// has answered a loaded save. Let go before it, the player falls past it or wakes up inside it, so they are held till it stands (player/place.ts).
// In the boot chunk, for the missions' own chunk is what is waited for.
import { climateNoise } from '../world/climate.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import type { Flat } from '../types/place.ts';
import { missionSites } from './sites.ts';

/** How far from a mission's middle its scene stands anything, metres. */
const REACH_M = 40;
const standing = new Set<string>();

/** All that is solid of the scene of `id` stands from now. Returns what says that it is gone. */
export function sceneStands(id: string) {
  standing.add(id);
  return () => { standing.delete(id); };
}
/** Whether the scene about a place stands; null where no mission has built. */
export function sceneAbout(at: Flat): boolean | null {
  const noise = climateNoise();
  for (const [id, s] of Object.entries(missionSites(noise, landBeforeMissions(noise)))) if (s && Math.hypot(s.x - at.x, s.z - at.z) < REACH_M) return standing.has(id);
  return null;
}
