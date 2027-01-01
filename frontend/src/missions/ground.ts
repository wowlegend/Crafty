// ground.ts: the ground the missions take up, for what the world itself puts there: its trees (world/treeless.ts) and its caves (world/caves/where.ts).
import { MISSION_SITES, missionSites, missionTreeless, toWorld } from './sites.ts';
import { BEAM, riftSite, riftTreeless } from './rift/site.ts';
import { onPupTrail, pupSite } from './pup/where.ts';
import type { Flat } from '../types/place.ts';
import type { LandAt, Noise } from '../world/worldNoise.ts';

/** Whether a mission keeps trees off a column: its site, the rift's, the pup's trail. */
export const missionsTreeless = (noise2D: Noise, x: number, z: number, landAt: LandAt) => missionTreeless(noise2D, x, z, landAt) || riftTreeless(noise2D, x, z, landAt) || onPupTrail(noise2D, x, z);

/** The circles the missions stand in. */
export function missionGround(noise2D: Noise, landAt: LandAt): (Flat & { r: number })[] {
  const sites = missionSites(noise2D, landAt);
  return [
    ...MISSION_SITES.map(({ id, box, blend }) => ({ ...toWorld(sites[id], (box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2), r: Math.hypot(box.x1 - box.x0, box.z1 - box.z0) / 2 + blend + 6 })),
    { ...toWorld(riftSite(noise2D, landAt), BEAM.x, BEAM.z), r: 16 },
  ];
}

/** Whether the pup's trail, or the stone by its end, comes anywhere that `there` says. It is laid over the land as it lies, so what is stood on the land afterwards has to give way to it. */
export function trailMeets(noise2D: Noise, there: (x: number, z: number) => boolean) {
  const site = pupSite(noise2D);
  if (!site) return false;
  const { points, seal } = site;
  return there(seal.x, seal.z) || points.some((p, i) => { const q = points[i + 1] ?? p; for (let k = 0; k < 9; k++) if (there(p.x + ((q.x - p.x) * k) / 9, p.z + ((q.z - p.z) * k) / 9)) return true; return false; });
}

/** Whether the pup's trail passes within `m` of (x, z). Finding it takes a fifth of a second, once a world, so nothing is asked where none ever runs. */
export function trailWithin(noise2D: Noise, x: number, z: number, m: number) {
  const far = Math.hypot(x, z);
  return far > 118 && far < 680 && !!pupSite(noise2D)?.points.some((p) => Math.hypot(p.x - x, p.z - z) < m);
}
