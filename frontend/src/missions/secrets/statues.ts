// statues.ts: the statues of the land that hold a secret, near a place. Pure; the same on every screen.
import { landmarkAt } from '../../world/shrines.ts';
import { landmarkStanding } from '../../world/landmarkField.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import type { Flat } from '../../types/place.ts';

/** A statue as it stands: `key` is its chunk's, `y` the drawn ground at its middle. */
export interface Statue extends Flat { key: string; kind: LandmarkKind; y: number; yaw: number }

const CHUNK = 16;
/** Every statue of `kinds` within `reach` metres of a place. */
export function statuesNear(at: Flat, reach: number, kinds: readonly LandmarkKind[]): Statue[] {
  const out: Statue[] = [], px = Math.floor(at.x / CHUNK), pz = Math.floor(at.z / CHUNK), r = Math.ceil(reach / CHUNK);
  for (let cz = pz - r; cz <= pz + r; cz++) {
    for (let cx = px - r; cx <= px + r; cx++) {
      const site = landmarkAt(cx, cz);
      if (!site || site.type === 0 || Math.hypot(site.worldX - at.x, site.worldZ - at.z) > reach) continue;
      const { kind, y, yaw } = landmarkStanding(site);
      if (kinds.includes(kind)) out.push({ key: `${cx}_${cz}`, kind, x: site.worldX, z: site.worldZ, y, yaw });
    }
  }
  return out;
}
