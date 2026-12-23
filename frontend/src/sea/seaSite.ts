// seaSite.ts — where a world's pirate sea lies. Pure, and a function of the world's own noise (as missions/sites.ts is), so
// the terrain worker, the far field and the main thread find the same water for any seed.
//
// The sea is a disc of open water too wide to miss: it wants ground that is mostly sea already, so little land drowns, and
// a dry walk from the Hearth to its cove. Every world gets one: the search scores each place and takes the best.
import { missionSites, BEFORE_THE_SEA, MISSION_SITES, toWorld } from '../missions/sites.ts';
import { isLandmarkChunk } from '../world/landmarks.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { LAIR_CALM_INNER, LAIR_SITE } from '../world/wilds.ts';
import type { LandAt, Noise } from '../world/worldNoise.ts';
import type { Frame } from '../missions/sites.ts';
import type { SitePlan } from '../missions/types.ts';

/** Radius of the water no shore reaches into (but the cove's), metres. */
export const SEA_R = 460;
/** Metres past SEA_R within which the shore wanders, and past the shore within which the land is lowered to meet it. */
export const SHORE_WANDER = 124;
export const SHORE_EDGE = 90;
/** No column nearer the Hearth than this is the sea's to touch, metres. */
export const HOME_KEEP = 285;
/** The sea's middle lies this far from the Hearth, and at least this far from the dragon's lair. */
export const SEA_NEAR = 900;
export const SEA_FAR = 1100;
export const LAIR_CLEAR = SEA_R + SHORE_WANDER + SHORE_EDGE + LAIR_CALM_INNER;
/** The cove's beach in the sea's frame: +z is home. */
export const COVE_Z = 445;

const RINGS = [SEA_NEAR, 940, 980, 1020, 1060, SEA_FAR];
const BEARINGS = 48;
// The natural land is read on a grid this coarse: a continent's shore bends over hundreds of metres.
const GRID = 44;
const HALF = SEA_FAR + SEA_R + GRID;
const N = Math.ceil((2 * HALF) / GRID) + 1;
/** Where the world's own shore ramp has passed under the water (world/oceanProfile.js: it starts at -0.35). */
const WET = -0.4;

/** How far a mission's shaped land reaches from its site, metres. */
const missionReach = ({ box, blend }: SitePlan) => {
  return Math.max(Math.abs(box.x0), box.x1, Math.abs(box.z0), box.z1) + blend;
};

/** Where a world's sea lies, and how good a place that is. */
export interface FoundSea extends Frame {
  /** How much of its disc was sea already. */
  share: number;
  /** Metres of water on the straight walk from the Hearth to the cove. */
  wet: number;
  cost: number;
}
/** The best place for the sea. `landAt` is the land before any mission shapes it. */
export function findSea(noise2D: Noise, landAt: LandAt): FoundSea {
  const wet = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    wet[i * N + j] = noise2D((-HALF + i * GRID) * 0.0011, (-HALF + j * GRID) * 0.0011) < WET ? 1 : 0;
  }
  const isWet = (x: number, z: number) => wet[Math.round((x + HALF) / GRID) * N + Math.round((z + HALF) / GRID)] === 1;
  const shrines: number[] = [];
  const C = Math.ceil(HALF / CHUNK_SIZE);
  for (let cx = -C; cx < C; cx++) for (let cz = -C; cz < C; cz++) {
    if (!isLandmarkChunk(cx, cz)) continue;
    const x = (cx + 0.5) * CHUNK_SIZE, z = (cz + 0.5) * CHUNK_SIZE;
    if (!isWet(x, z)) shrines.push(x, z);
  }
  const sites = missionSites(noise2D, landAt);
  const keepOff = MISSION_SITES.slice(0, BEFORE_THE_SEA).map((plan) => ({ ...sites[plan.id], r: SEA_R + SHORE_WANDER + SHORE_EDGE + missionReach(plan) }));

  const first = (noise2D(311.7, 829.3) * 0.5 + 0.5) * BEARINGS;
  let best: FoundSea | null = null;
  for (let k = 0; k < BEARINGS; k++) {
    const a = ((first + k) % BEARINGS) * (2 * Math.PI / BEARINGS);
    for (const r of RINGS) {
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
      let cost = 0;
      const lair = Math.hypot(x - LAIR_SITE.x, z - LAIR_SITE.z);
      if (lair < LAIR_CLEAR) cost += 1000 + (LAIR_CLEAR - lair);
      for (const s of keepOff) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r) cost += 1000 + (s.r - d); }
      const home = Math.atan2(-x, -z) / (Math.PI / 2);
      const turn = ((Math.round(home) % 4) + 4) % 4;
      cost += Math.abs(home - Math.round(home)) * 90 + (r - RINGS[0]) * 0.05;
      if (best && cost >= best.cost) continue;
      const at = { x, z, turn };

      // Land drowned: what is not sea already.
      let sea = 0, n = 0;
      for (let i = -SEA_R; i <= SEA_R; i += GRID) for (let j = -SEA_R; j <= SEA_R; j += GRID) {
        if (i * i + j * j > SEA_R * SEA_R) continue;
        n++;
        if (isWet(x + i, z + j)) sea++;
      }
      const share = sea / n;
      cost += (1 - share) * 100;
      // The walk to the cove, and the land the cove leans on.
      const cove = toWorld(at, 0, COVE_Z);
      const steps = Math.ceil(Math.hypot(cove.x, cove.z) / 20);
      let water = 0;
      for (let i = 2; i < steps; i++) if (noise2D(cove.x * (i / steps) * 0.0011, cove.z * (i / steps) * 0.0011) < WET) water++;
      cost += water > 0 ? 160 + water * 8 : 0;
      for (const [lx, lz] of [[0, 500], [-60, 510], [60, 510], [0, 560]]) {
        const p = toWorld(at, lx, lz);
        const h = landAt(p.x, p.z);
        cost += h < 34 ? 25 : Math.max(0, h - 62) * 0.5;
      }
      // The land takes its climate from where the cove lies (world/wilds.ts). This was that place's climate before it did, kept so
      // that a world begun then has its sea where it was.
      const cold = Math.max(0, 0.46 - (noise2D((cove.x + 500) * 0.005, (cove.z + 500) * 0.005) * 0.5 + 0.5));
      cost += cold * 160;
      for (let i = 0; i < shrines.length; i += 2) if (Math.hypot(shrines[i] - x, shrines[i + 1] - z) < SEA_R) cost += 3;
      if (!best || cost < best.cost) best = { x, z, turn, share, wet: water * 20, cost };
    }
  }
  return best!;
}
