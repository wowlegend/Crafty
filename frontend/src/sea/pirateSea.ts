// pirateSea.ts — THE PIRATE SEA: a kilometre of open water with islands in it, and a cove on its home shore, that every
// world has, as a record of its places by name. Pure, and the same for a world whoever asks. The water and the ground
// themselves are seaColumn.ts's, a column at a time; their shapes are seaLand.ts's.
//
// THE FRAME is missions/sites.ts's: local (x, z) with +z toward the Hearth, turned by quarter turns. A yaw here is a turn
// about y for a model built with its bow, or its front, along the frame's -z: out to sea from the cove, and onto the beach
// at an island's landing.
import { siteYaw, toLocal, toWorld } from '../missions/sites.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { SEA_R, SHORE_EDGE } from './seaSite.ts';
import { BERTH, DOCK, ISLANDS, OLD_MAN, REEF_GAPS, SLEEPER_FLAT, SLEEPER_MARK, TAVERN, coveBeach, coveShore, islandAt, type IslandId, type SpotName } from './seaLand.ts';
import { seaPlace, type SeaPlace } from './seaColumn.ts';
import type { LandAt, Noise } from '../world/worldNoise.ts';
import type { Flat, Point } from '../types/place.ts';

export { seaAt, seaKeepsWhole, seaTreeless } from './seaColumn.ts';

const { stone: STONE, dirt: PATH } = BLOCK_ID;

const at = (sea: SeaPlace, lx: number, lz: number): Flat => { const p = toWorld(sea, lx, lz); return { x: p.x, z: p.z }; };

/** The ground's height at a point of the sea's frame on an island or the cove's own beach, world y. */
function builtGround(lx: number, lz: number) {
  const isle = islandAt(lx, lz);
  if (isle) return SEA_LEVEL + isle.up;
  return SEA_LEVEL + coveBeach(lx, lz, coveShore(lx, lz));
}
const spot = (sea: SeaPlace, lx: number, lz: number): Readonly<Point> => { const p = toWorld(sea, lx, lz); return Object.freeze({ x: p.x, y: builtGround(lx, lz), z: p.z }); };

/** A ship's middle stands this far from the sand her bow is on. */
const BOW_TO_MIDDLE = 11;

type Spots = { [Name in SpotName | 'treasure' | `gap${number}`]?: Readonly<Point> };

function recordOf(sea: SeaPlace) {
  const yaw = siteYaw(sea);
  const islands = ISLANDS.map((it) => {
    const spots: Spots = {};
    for (const [name, [u, v]] of Object.entries(it.spots)) spots[name as SpotName] = spot(sea, it.x + u, it.z + v);
    if (it.id === 'reef') REEF_GAPS.forEach(([u, v], i) => { spots[`gap${i + 1}`] = Object.freeze({ ...at(sea, it.x + u * 52, it.z + v * 52), y: SEA_LEVEL }); });
    if (it.id === 'sleeper') {
      const m = at(sea, it.x, it.z);
      spots.treasure = Object.freeze({ x: m.x + SLEEPER_MARK.x, y: spots.beach!.y + SLEEPER_MARK.up, z: m.z });
    }
    const { u, v } = it.land;
    return Object.freeze({
      id: it.id, ...at(sea, it.x, it.z), r: it.r,
      top: SEA_LEVEL + it.top,
      land: Object.freeze({ ...at(sea, it.x + u, it.z + v + BOW_TO_MIDDLE), yaw, shore: spot(sea, it.x + u, it.z + v - 2) }),
      spots: Object.freeze(spots),
    });
  });
  const dock = Object.freeze({ ...DOCK, yaw, from: Object.freeze(at(sea, DOCK.x, DOCK.z0)), to: Object.freeze(at(sea, DOCK.x, DOCK.z1)) });
  const cove = Object.freeze({
    ...at(sea, 0, 446), y: builtGround(0, 446), yaw, dock,
    berth: Object.freeze({ ...at(sea, BERTH.x, BERTH.z), yaw }),
    tavern: Object.freeze({ ...spot(sea, TAVERN.x, TAVERN.z), half: TAVERN.half, yaw }),
    oldMan: spot(sea, OLD_MAN.x, OLD_MAN.z),
  });
  return Object.freeze({ ...sea, yaw, r: SEA_R, edge: SHORE_EDGE, cove, islands: Object.freeze(islands) });
}

export type PirateSea = ReturnType<typeof recordOf>;
const records = new WeakMap<SeaPlace, PirateSea>();

/** The world's pirate sea. `landAt` is the world's land before any mission or sea shapes it (world/heightAt.ts landBeforeMissions). */
export function pirateSea(noise2D: Noise, landAt: LandAt): PirateSea {
  const place = seaPlace(noise2D, landAt);
  let sea = records.get(place);
  if (!sea) records.set(place, sea = recordOf(place));
  return sea;
}

/** A point of the sea's frame in the world, and back (the mission sites' own frame). */
export const seaToWorld = toWorld;
export const worldToSea = toLocal;

// ---- What grows ------------------------------------------------------------------------------------------------------------

/** Each place's palms: metres between two of them (before each is shaken off its grid), the share of those places that
 *  has one, and the most there may be. */
const PALMS: Readonly<Record<IslandId | 'cove', readonly [step: number, share: number, most: number]>> = {
  wreck: [5.4, 0.5, 38], skull: [5.4, 0.55, 13], reef: [5.4, 0.35, 11], sleeper: [5.4, 0.5, 16], cove: [5.4, 0.62, 26],
  secret1: [3.6, 0.5, 5], secret2: [3.6, 0.4, 2], secret3: [3.6, 0.4, 4], secret4: [3.2, 0.8, 5], secret5: [3.4, 0.7, 5],
};
/** A steady 0..1 for a place: the palms are the same on every machine. */
const toss = (i: number, j: number, salt: number) => {
  let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The points about a palm's foot that must lie nearly level with it, metres. */
const AROUND: readonly (readonly [dx: number, dz: number])[] = [[1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]];

/** A palm in the sea's own frame, `up` over the still water; `luck` orders them. */
interface Palm extends Flat { luck: number; up: number; scale: number; yaw: number }
/** Every one, found once: the islands are the same in every world. */
let palms: Palm[] | null = null;
function growPalms() {
  const out: Palm[] = [];
  const grow = (key: keyof typeof PALMS, x0: number, x1: number, z0: number, z1: number, groundAt: (x: number, z: number) => number, clear: (x: number, z: number) => boolean, salt: number) => {
    const [step, share, most] = PALMS[key];
    const found: Palm[] = [];
    for (let i = Math.ceil(x0 / step); i * step <= x1; i++) for (let j = Math.ceil(z0 / step); j * step <= z1; j++) {
      const luck = toss(i, j, salt);
      if (luck > share) continue;
      const x = (i + (toss(i, j, salt + 1) - 0.5) * 0.8) * step, z = (j + (toss(i, j, salt + 2) - 0.5) * 0.8) * step;
      const up = groundAt(x, z);
      if (!(up >= 0.8 && up <= 7) || clear(x, z)) continue;
      if (!(Math.max(...AROUND.map(([dx, dz]) => Math.abs(groundAt(x + dx, z + dz) - up))) < 1.05)) continue; // a slope, or a rock's foot
      found.push({ luck, x, z, up, scale: 0.8 + 0.45 * toss(i, j, salt + 3), yaw: toss(i, j, salt + 4) * Math.PI * 2 });
    }
    out.push(...found.sort((a, b) => a.luck - b.luck).slice(0, most));
  };
  ISLANDS.forEach((it, k) => {
    const spots = Object.values(it.spots);
    const near = (x: number, z: number) => spots.some(([u, v]) => Math.hypot(x - it.x - u, z - it.z - v) < 5)
      || (Math.abs(x - it.x - it.land.u) < 5 && z - it.z > it.land.v - 14); // the way in from the bow
    grow(it.id, it.x - it.r - 14, it.x + it.r + 14, it.z - it.r - 14, it.z + it.r + 14, (x, z) => {
      const isle = islandAt(x, z);
      if (it.id === 'sleeper' && Math.hypot(x - it.x, z - it.z) < SLEEPER_FLAT + 1) return NaN; // where the giant walks
      return isle && isle.paint !== STONE && isle.paint !== PATH ? isle.up : NaN;
    }, near, 11 + k * 7);
  });
  // The cove's beach is kept open: palms stand along its back and its sides, off the tavern and the dock's walk.
  grow('cove', -40, 40, 426, 477, (x, z) => coveBeach(x, z, coveShore(x, z)), (x, z) => (Math.abs(x) < 30 && z < 467)
    || Math.max(Math.abs(x - TAVERN.x), Math.abs(z - TAVERN.z)) < TAVERN.half + 3 || Math.abs(x) < 4, 97);
  return out;
}

/** Where palms stand in the world, on every island and round the cove. The same every time. */
export function palmSpots(sea: SeaPlace) {
  palms ??= growPalms();
  return palms.map((p) => ({ ...at(sea, p.x, p.z), y: SEA_LEVEL + p.up, scale: p.scale, yaw: p.yaw }));
}
