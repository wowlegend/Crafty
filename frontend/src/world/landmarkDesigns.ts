// landmarkDesigns.ts: every landmark the world can stand up, in one table, and the rule for which one stands where. The models are
// scripts/art/build-landmark.py's; placeModels.ts loads them and LandmarkModels.tsx draws them.
//
// To put one somewhere yourself (a quest's place, a dungeon's door):
//   placeLandmark({ key: 'sunken-bell', kind: 'head', x: 200, z: -340 })
// and it is drawn near and far, lit and given its colliders like the rest. `removeLandmark(key)` takes it away.
//
// Every design keeps its middle open (2.5 m round the origin, 6 m up) for a chest and for the player.

import type { BiomeName } from './biomeTable.ts';
import type { LandmarkType } from './landmarks.ts';
import type { Triple } from '../types/place.ts';

/** The light of a relit shrine. */
export const LIT_EMBER = '#FFB347';

interface LandmarkDesign {
  /** Metres from the ground to its highest point. */
  readonly top: number;
  /** Metres from its middle to its furthest wall: what must be clear of trees. */
  readonly reach: number;
  /** Metres from its middle its laid stones run: no grass grows through them. */
  readonly floor: number;
  /** Metres up, the top of the low stone in its middle, where a chest stands. */
  readonly altar: number;
  /** Metres up, where its own light hangs (a relit shrine's column stands on it). */
  readonly light: number | null;
  /** Where its light is seen from afar after dark, in its own frame (x, up, z): a point that never grows too small. */
  readonly star: Triple;
  /** The full model is drawn within this many metres, the simple one past it. */
  readonly near: number;
  /** May stand as the one great landmark of its 768 m square, seen from 2.4 km. */
  readonly great: boolean;
}
export type LandmarkKind = 'shrine' | 'gate' | 'head' | 'waypost' | 'spire' | 'circle' | 'eldertree' | 'beacon' | 'bridge' | 'guardian' | 'temple' | 'lair' | 'king' | 'spirit' | 'skull' | 'owl' | 'loft' | 'whale' | 'hotspring';
export const LANDMARK_DESIGNS: Readonly<Record<LandmarkKind, LandmarkDesign>> = {
  shrine: { top: 26, reach: 15, floor: 5.5, altar: 1.2, light: 12.6, star: [0, 12.6, -1.4], near: 130, great: false },
  gate: { top: 11, reach: 10, floor: 1.2, altar: 0, light: null, star: [0, 9.5, 0], near: 100, great: false },
  head: { top: 10.5, reach: 17, floor: 3.3, altar: 0.94, light: null, star: [1, 5.6, -3.4], near: 90, great: false },
  king: { top: 10.3, reach: 13.5, floor: 3.3, altar: 0.94, light: null, star: [0.4, 8.6, -4.4], near: 90, great: false },
  spirit: { top: 11.2, reach: 14.5, floor: 1.2, altar: 0.47, light: null, star: [0, 8.7, -5], near: 90, great: false },
  skull: { top: 11.4, reach: 19, floor: 0, altar: 0, light: null, star: [0.8, 5.6, -6], near: 90, great: false },
  owl: { top: 7.6, reach: 7.5, floor: 0, altar: 0, light: null, star: [2.2, 1.6, -4], near: 70, great: false },
  waypost: { top: 13, reach: 6, floor: 2.6, altar: 0, light: 5.8, star: [0, 5.8, -0.6], near: 90, great: false },
  spire: { top: 75, reach: 26, floor: 6.1, altar: 1.2, light: 62.5, star: [9.5, 62.5, -17.5], near: 260, great: true },
  circle: { top: 38, reach: 24, floor: 7.1, altar: 1.2, light: 21, star: [0, 21, 0], near: 220, great: true },
  eldertree: { top: 60, reach: 26, floor: 4.5, altar: 0.94, light: 8.8, star: [0, 8.8, -0.6], near: 260, great: true },
  beacon: { top: 66, reach: 15, floor: 5.5, altar: 1.2, light: 55.4, star: [0, 55.4, 0], near: 260, great: true },
  bridge: { top: 45, reach: 46, floor: 5.1, altar: 0.94, light: null, star: [-13, 36.8, 0], near: 260, great: true },
  guardian: { top: 39.5, reach: 25, floor: 3.3, altar: 0.94, light: null, star: [0, 36, -10.4], near: 200, great: true },
  temple: { top: 50, reach: 44, floor: 5.5, altar: 0.94, light: null, star: [0, 27, -16], near: 240, great: true },
  loft: { top: 53, reach: 21, floor: 5.5, altar: 0, light: null, star: [0, 48, -12], near: 150, great: true },
  whale: { top: 21, reach: 44, floor: 0, altar: 0, light: null, star: [0, 9.2, 0], near: 200, great: true },
  hotspring: { top: 11, reach: 27, floor: 6.5, altar: 0, light: null, star: [0, 11.6, -15.6], near: 150, great: true },
  lair: { top: 95, reach: 56, floor: 34, altar: 0, light: 80, star: [-2.5, 80, -30], near: 320, great: true },
};

// Which great designs suit which land, for a shrine's site (type 0, it can be relit) and a ruin's (type 1).
const GREAT_SHRINES: Partial<Record<BiomeName, readonly LandmarkKind[]>> & { plains: readonly LandmarkKind[] } = {
  forest: ['eldertree', 'spire'], jungle: ['eldertree', 'circle'], swamp: ['eldertree', 'spire'],
  plains: ['circle', 'beacon', 'spire'], meadow: ['circle', 'beacon'], savanna: ['circle', 'beacon'],
  snow: ['spire', 'beacon', 'circle', 'eldertree'], taiga: ['beacon', 'spire', 'eldertree'], desert: ['spire', 'beacon'], mesa: ['spire', 'circle'],
};
const GREAT_RUINS: typeof GREAT_SHRINES = {
  forest: ['temple', 'guardian'], jungle: ['temple', 'guardian'], swamp: ['temple', 'bridge'],
  plains: ['bridge', 'guardian'], meadow: ['guardian', 'bridge'], savanna: ['whale', 'bridge', 'guardian'],
  snow: ['whale', 'guardian', 'whale', 'temple'], taiga: ['guardian', 'temple'], desert: ['whale', 'guardian', 'whale', 'bridge'], mesa: ['whale', 'bridge', 'guardian'],
};
/** And in a world with warm springs (worldSeed.ts SPRINGS). A list that is changed in place takes away what stands in worlds people live in. */
const SPRINGS_TOO: Partial<Record<BiomeName, readonly LandmarkKind[]>> = { snow: ['hotspring', 'guardian', 'whale', 'temple'], taiga: ['guardian', 'hotspring', 'temple', 'hotspring'] };
const SMALL_RUINS: Partial<Record<BiomeName, readonly LandmarkKind[]>> & { plains: readonly LandmarkKind[] } = {
  plains: ['gate', 'head', 'king', 'owl', 'waypost'],
  forest: ['spirit', 'gate', 'spirit', 'owl', 'head'], jungle: ['spirit', 'king', 'spirit', 'head', 'gate'], swamp: ['spirit', 'king', 'head', 'waypost'], taiga: ['spirit', 'owl', 'gate', 'head', 'waypost'],
};
/** The nearest great ruin, if it is this near the Hearth, is the kneeling knight: who bows to him finds a fight (missions/secrets/knight.ts), and
 *  left to chance he stood a mile off in most worlds. */
export const WATCH_M = 900;
/** The next nearest is a hill that hangs in the air, if it is this near: each new player sees one from the hills of home and asks how that can be. Of
 *  all the others this share. */
export const LOFTS_M = 1300;
const LOFTS = 0.4;
/** Within this of the Blight Heart half the small ruins are the bones of what came before it: the way to the dragon. */
export const BONES_M = 620;

/** What the ground of a biome lays on old stone: `moss` its colour and how much of it there is, `snow` and `sand` the
 *  shares of each on what faces up. */
export const LANDMARK_WEAR: Readonly<Partial<Record<BiomeName, { moss: string; amount: number; snow: number; sand: number }>>> = {
  forest: { moss: '#76914C', amount: 1, snow: 0, sand: 0 }, jungle: { moss: '#668F44', amount: 1.15, snow: 0, sand: 0 },
  swamp: { moss: '#74834A', amount: 1.15, snow: 0, sand: 0 }, plains: { moss: '#8A9E58', amount: 0.8, snow: 0, sand: 0 },
  meadow: { moss: '#88A458', amount: 0.85, snow: 0, sand: 0 }, savanna: { moss: '#A9A152', amount: 0.55, snow: 0, sand: 0.35 },
  taiga: { moss: '#76904F', amount: 0.9, snow: 0.15, sand: 0 }, snow: { moss: '#8C9A6C', amount: 0.3, snow: 1, sand: 0 },
  desert: { moss: '#C9A768', amount: 0.15, snow: 0, sand: 1 }, mesa: { moss: '#B98A55', amount: 0.2, snow: 0, sand: 0.8 },
};

/** A repeatable 0 to 1 from a chunk and a salt. */
export function siteHash(cx: number, cz: number, salt: number) {
  let h = (0x9e3779b9 ^ Math.imul(cx | 0, 0x85ebca6b) ^ Math.imul(cz | 0, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x3ad8eb39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The design a landmark site is built to: by its type (0 a shrine, 1 a ruin), whether it is its square's great one, and
 *  the land it stands on; a small ruin close before a shrine (`guards`) is the gate to it, and one on the way to the dragon
 *  (`bones`) may be a skull. `near` is what a great ruin owes to being close to home. `springs`: this world has them. */
export function landmarkKind({ cx, cz, type }: { cx: number; cz: number; type: LandmarkType }, great: boolean, biome: BiomeName, guards = false, bones = false, near: 'guardian' | 'loft' | null = null, springs = false): LandmarkKind {
  const pick = (list: readonly LandmarkKind[]) => list[Math.floor(siteHash(cx, cz, 31) * list.length)];
  if (great && near) return near;
  if (great && type !== 0 && siteHash(cx, cz, 43) < LOFTS) return 'loft';
  if (great && type !== 0 && springs && SPRINGS_TOO[biome]) return pick(SPRINGS_TOO[biome]);
  if (great) return pick((type === 0 ? GREAT_SHRINES : GREAT_RUINS)[biome] || (type === 0 ? GREAT_SHRINES : GREAT_RUINS).plains);
  if (type === 0) return 'shrine';
  if (guards) return 'gate';
  return bones && siteHash(cx, cz, 37) < 0.5 ? 'skull' : pick(SMALL_RUINS[biome] || SMALL_RUINS.plains);
}

/**
 * The turn (about Y, radians) of a landmark at (x, z): its front looks toward the Hearth, where the road to it comes
 * from. A great one turns off that line by up to 40 degrees, so no two on a skyline show the same side.
 */
export function landmarkYaw(x: number, z: number, wander = 0) {
  return Math.atan2(-x, -z) + (wander - 0.5) * 2 * (40 * Math.PI) / 180;
}

/** A landmark somebody stood up, beside the ones the world's seed stands. */
interface PlacedLandmark {
  key: string;
  kind: LandmarkKind;
  x: number;
  z: number;
  yaw: number;
  lit: boolean;
  /** It carries to the horizon as a great one. */
  far: boolean;
}
const placed = new Map<string, PlacedLandmark>();
let placedVersion = 0;
/** Stand a landmark up; left alone it looks to the Hearth, unlit, and is seen from near only. */
export function placeLandmark(site: Pick<PlacedLandmark, 'key' | 'kind' | 'x' | 'z'> & Partial<PlacedLandmark>) {
  if (!LANDMARK_DESIGNS[site.kind]) throw new RangeError(`placeLandmark: no design "${site.kind}"`);
  placed.set(site.key, { yaw: landmarkYaw(site.x, site.z), lit: false, far: false, ...site });
  placedVersion += 1;
}
export function removeLandmark(key: string) {
  if (placed.delete(key)) placedVersion += 1;
}
export const placedLandmarks = () => placed.values();
export const placedLandmarksVersion = () => placedVersion;
