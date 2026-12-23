// statues.ts: the statues of the land that hold a secret, near a place. Pure; the same on every screen.
import { landmarkAt } from '../../world/shrines.ts';
import { landmarkStanding } from '../../world/landmarkField.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import type { Flat } from '../../types/place.ts';

/** A statue as it stands: `key` is its chunk's, `y` the drawn ground at its middle. */
export interface Statue extends Flat { key: string; kind: LandmarkKind; y: number; yaw: number }

const CHUNK = 16;
const statueOf = (cx: number, cz: number): Statue | null => {
  const site = landmarkAt(cx, cz);
  if (!site || site.type === 0) return null;
  const { kind, y, yaw } = landmarkStanding(site);
  return { key: `${cx}_${cz}`, kind, x: site.worldX, z: site.worldZ, y, yaw };
};
/** The ruin whose chunk is `key`, or null. */
export function statueAt(key: string): Statue | null {
  const m = /^(-?\d+)_(-?\d+)$/.exec(key);
  return m && statueOf(Number(m[1]), Number(m[2]));
}
/** Every statue of `kinds` within `reach` metres of a place. */
export function statuesNear(at: Flat, reach: number, kinds: readonly LandmarkKind[]): Statue[] {
  const out: Statue[] = [], px = Math.floor(at.x / CHUNK), pz = Math.floor(at.z / CHUNK), r = Math.ceil(reach / CHUNK);
  for (let cz = pz - r; cz <= pz + r; cz++) {
    for (let cx = px - r; cx <= px + r; cx++) {
      const s = statueOf(cx, cz);
      if (s && kinds.includes(s.kind) && Math.hypot(s.x - at.x, s.z - at.z) <= reach) out.push(s);
    }
  }
  return out;
}
