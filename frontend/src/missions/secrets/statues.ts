// statues.ts: the statues of the land that hold a secret, near a place. Pure; the same on every screen.
import { landmarkAt } from '../../world/shrines.ts';
import { landmarkStanding } from '../../world/landmarkField.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import type { Flat } from '../../types/place.ts';
import { FALLEN_KING } from '../bell/site.ts';
import { siteYaw, toWorld } from '../sites.ts';
import { sitesHere } from '../ward.ts';

/** A statue as it stands: `key` is its chunk's, or the name of the one that was set up by hand, `y` the drawn ground at its middle. */
export interface Statue extends Flat { key: string; kind: LandmarkKind; y: number; yaw: number }

const CHUNK = 16;
const statueOf = (cx: number, cz: number): Statue | null => {
  const site = landmarkAt(cx, cz);
  if (!site || site.type === 0) return null;
  const { kind, y, yaw } = landmarkStanding(site);
  return { key: `${cx}_${cz}`, kind, x: site.worldX, z: site.worldZ, y, yaw };
};
/** The king over the Sunken Bell, the first most players meet: he stands by the mission's plan and not by a chunk (bell/scene.tsx BellFar). */
const BELL_KING = 'bell-king';
function bellKing(): Statue | null {
  const { bell } = sitesHere();
  if (!bell) return null;
  const turn = bell.turn ?? 0, p = toWorld({ ...bell, turn }, FALLEN_KING.x, FALLEN_KING.z);
  return { key: BELL_KING, kind: 'king', ...p, y: surfaceBlockAt(p.x, p.z).groundY + 0.5, yaw: siteYaw({ turn }) };
}
/** The ruin whose chunk is `key`, or null. */
export function statueAt(key: string): Statue | null {
  if (key === BELL_KING) return bellKing();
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
  const king = kinds.includes('king') ? bellKing() : null;
  if (king && Math.hypot(king.x - at.x, king.z - at.z) <= reach) out.push(king);
  return out;
}
