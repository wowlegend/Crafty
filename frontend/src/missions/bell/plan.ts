// plan.ts — the Sunken Bell's rooms and where its parts stand, in the site's local frame (missions/sites.ts): +z is the way
// home, and h is metres over the hall's floor. Pure data: the worker builds the stone from ROOMS, and the running mission
// (missions/bell/run.ts), its props and its tests read the same numbers.
//
//   the bowl (0, 0) -> an arch choked with sand, and a stair behind it north and down -> the hall's south gallery, ten
//   metres over its floor
//   the hall: an octagon round the great bell; a ledge at five on the west, stairs from the floor to the gallery
//   west, at five: the barred room (the low bell can only be struck from afar)
//   east, at the floor: a plug of sand, and behind it a shaft whose chest lies at ten: the way up is the water
//   north, at the floor: the gate the great bell's fall wakes, and the sanctum with its treasure and the well home
import { BLOCK_ID } from '../../world/blockIds.js';
import { AIR, box, room, rasterize, type Blueprint, type BoxWrite, type Span } from '../blueprint.ts';
import type { Local } from '../types.ts';

const T = BLOCK_ID.tidestone;
const S = BLOCK_ID.sand;
const C = BLOCK_ID.crackstone;

/** The hall's middle, z. */
export const HALL_Z = -21;
/** The gallery, the walkway and the chest stand here; the high water's face too. */
export const HIGH = 10;
/** The west ledge, the barred room and the middle water's face. */
export const MID = 5;
/** The land over it all is this far above the floor (sites.ts BELL.depth), the bowl's sand three under that. */
export const LAND_H = 24;
export const BOWL_H = 21;

const octagon = (r: number) => (x: number, _h: number, z: number) => {
  const dx = Math.abs(x), dz = Math.abs(z - HALL_Z);
  return dx <= r && dz <= r && dx + dz <= Math.round(r * 1.45);
};

const BOUNDS = { x: [-24, 21], h: [-2, 31], z: [-46, 11] } as const;

/** Which step of the stair the arch stands over. */
const ARCH_K = 2;
const stairs: BoxWrite[] = [];
for (let k = 0; k <= 11; k++) {
  const z = 2 - k, step = BOWL_H - k; // the step's top
  // Two steps stand open to the sky, then the stair goes in under its arch. Sand fills the arch two metres deep: it is the
  // only way in, and the walls beside it do not give.
  const open = k < 2;
  stairs.push(box(T, [-2, 2], [step - 2, open ? BOWL_H : step + 4], [z, z]));
  if (k === ARCH_K) stairs.push(box(T, [-3, 3], [step - 1, step + 5], [z, z]), box(T, [-2, 2], [step + 6, step + 6], [z, z]));
  stairs.push(box(k === ARCH_K || k === ARCH_K + 1 ? S : AIR, [-1, 1], [step, open ? BOWL_H : step + 3], [z, z]));
}
/** The arch over the way in: the middle of its face, over the opening. */
export const ARCH = Object.freeze({ x: 0.5, h: BOWL_H - ARCH_K + 5, z: 3 - ARCH_K });

/** What still stands of the bell tower over the bowl, seen from the Hearth's side of the land: four broken pillars. */
const pillar = (x: number, z: number, top: number) => [box(T, [x, x + 1], [17, top], [z, z + 1]), box(T, [x - 1, x + 2], [17, 22], [z - 1, z + 2])];

const ROOMS = [
  ...stairs,
  ...pillar(-9, 7, 30), ...pillar(8, 7, 27), ...pillar(-9, -9, 28), ...pillar(8, -9, 31),
  // The hall.
  box(T, [-11, 11], [-2, 18], [HALL_Z - 11, HALL_Z + 11], octagon(11)),
  box(AIR, [-9, 9], [0, 16], [HALL_Z - 9, HALL_Z + 9], octagon(9)),
  // The door from the stair, onto the south gallery.
  box(AIR, [-1, 1], [HIGH, HIGH + 2], [-11, -10]),
  // The gallery: the south side, and round the east as far as the cracked wall.
  box(T, [-9, 9], [HIGH - 1, HIGH - 1], [HALL_Z + 6, HALL_Z + 9], octagon(9)),
  box(T, [6, 9], [HIGH - 1, HIGH - 1], [HALL_Z - 3, HALL_Z + 6], octagon(9)),
  // The broken walkway toward the great bell.
  box(T, [-1, 1], [HIGH - 1, HIGH - 1], [HALL_Z + 4, HALL_Z + 6]),
  // The west ledge.
  box(T, [-9, -6], [MID - 1, MID - 1], [HALL_Z - 7, HALL_Z + 3], octagon(9)),
  box(T, [-6, -4], [MID - 1, MID - 1], [HALL_Z - 8, HALL_Z - 5], octagon(9)),
  // Floor to ledge along the north, ledge to gallery along the south: whatever the water does, there is a way up.
  ...[0, 1, 2, 3, 4].map((k) => box(T, [1 - k, 1 - k], [0, k], [HALL_Z - 7, HALL_Z - 5])),
  ...[0, 1, 2, 3, 4].map((k) => box(T, [-7 + k, -7 + k], [MID - 1, MID + k], [HALL_Z + 3, HALL_Z + 5])),
  // The barred room, its window and the low bell's niche behind it.
  ...room(T, [-20, -12], [MID, MID + 4], [HALL_Z - 4, HALL_Z + 4]),
  box(T, [-18, -13], [MID - 2, MID + 5], [HALL_Z - 13, HALL_Z - 5]),
  box(AIR, [-17, -14], [MID, MID + 3], [HALL_Z - 12, HALL_Z - 6]),
  box(AIR, [-17, -14], [MID + 1, MID + 2], [HALL_Z - 5, HALL_Z - 5]),
  box(AIR, [-11, -10], [MID, MID + 4], [HALL_Z - 1, HALL_Z + 1]),
  // The shaft behind the sand, its chest's shelf at ten, and the cracked wall back to the gallery.
  ...room(T, [12, 14], [0, 13], [HALL_Z - 1, HALL_Z + 1], 1),
  ...room(T, [15, 19], [HIGH, HIGH + 3], [HALL_Z - 1, HALL_Z + 1], 1),
  box(AIR, [12, 14], [0, 13], [HALL_Z - 1, HALL_Z + 1]),
  box(AIR, [15, 15], [HIGH, HIGH + 3], [HALL_Z - 1, HALL_Z + 1]),
  box(S, [10, 11], [0, 2], [HALL_Z - 1, HALL_Z + 1]),
  box(C, [10, 11], [HIGH, HIGH + 2], [HALL_Z - 1, HALL_Z + 1]),
  // The sanctum, its door, and the well that is the way home.
  ...room(T, [-5, 5], [0, 6], [HALL_Z - 23, HALL_Z - 13]),
  box(AIR, [-1, 1], [0, 3], [HALL_Z - 12, HALL_Z - 10]),
  box(T, [-2, 2], [7, LAND_H + 1], [HALL_Z - 23, HALL_Z - 19]),
  box(AIR, [-1, 1], [7, LAND_H + 1], [HALL_Z - 22, HALL_Z - 20]),
];

let plan: Blueprint | null = null;
/** The rooms as one block array, made on the first ask: the worker's, and the main thread's for the ward. */
export function bellPlan() {
  plan ||= rasterize(ROOMS, BOUNDS);
  return plan;
}

/** Whether a face of the plan's blocks is the tower's, and not one of the stair's or the hall's under it. */
export function outside(x: number, h: number, z: number, [, j]: readonly [i: number, j: number, k: number]) {
  if (h < BOWL_H - 0.01 || z < -11 || z > 11 || x < -11 || x > 12) return false;
  return !(x > -1.01 && x < 2.01 && z < (j ? 3 : 3.01) && z > -12 && (j > 0 ? h < BOWL_H + 0.01 : j < 0 || (h < BOWL_H + 2 && z < 2.99)));
}

const at = (x: number, h: number, z: number): Readonly<Local> => Object.freeze({ x, h, z });
/** Where the water stands: low, middle, high. */
export type Tide = 0 | 1 | 2;
export type BellKey = 'low' | 'mid' | 'high';
/** The tide bells: each calls the water to its own mark. */
export const BELLS: Readonly<Record<BellKey, { readonly at: Readonly<Local>; readonly tide: Tide }>> = Object.freeze({
  mid: Object.freeze({ at: at(4.5, HIGH + 1.7, HALL_Z + 8), tide: 1 }),
  high: Object.freeze({ at: at(-7.9, MID + 2.3, HALL_Z - 3.4), tide: 2 }),
  low: Object.freeze({ at: at(-15, MID + 1.6, HALL_Z - 10.4), tide: 0 }),
});
/** The great bell: where it hangs (the middle of its mouth), and how wide it is there. */
export const GREAT_BELL = Object.freeze({ at: at(0.5, HIGH - 2.6, HALL_Z + 0.5), radius: 2.5, height: 5 });
/** How long its chain is, up to the hall's roof; the tower's own, torn, is as long. */
export const CHAIN_M = 17 - GREAT_BELL.at.h - GREAT_BELL.height;
/** The water's face at each tide, metres over the floor; the hall stands dry at the first. */
export const TIDES = Object.freeze([-0.6, MID - 0.2, HIGH - 0.2] as const);
/** The chests: the bell's tongue at the shaft's head, and the sanctum's treasure. */
export const POWER_CHEST = at(17.5, HIGH, HALL_Z + 0.5);
export const TREASURE = at(0.5, 0, HALL_Z - 15.5);
/** The gate to the sanctum: its opening, one metre inside the hall's north wall. */
export const GATE = Object.freeze({ x: [-1, 2], h: [0, 4], z: HALL_Z - 10.5 });
/** The bars of the window onto the low bell. They hold a body back by their upper half alone, so a spell sent through the
 *  middle of the window meets nothing: a spell reads what is under it, not what is beside it. */
export const BARS = Object.freeze({ x: [-17, -13], h: [MID + 1, MID + 3], z: HALL_Z - 4.5, solid: [MID + 2.5, MID + 3] });
/** Where a player stands to send a spell through them: the barred room. */
export const BARRED = Object.freeze({ x: [-20.5, -11.5], h: [MID, MID + 5], z: [HALL_Z - 5, HALL_Z + 5] });
/** The well's grate, under its shaft. */
export const GRATE = Object.freeze({ x: [-1, 2], h: 6.8, z: [HALL_Z - 22, HALL_Z - 19] });
/** Every sand cell of the plug: the shaft takes the hall's water once one of them is gone. */
export const PLUG = Object.freeze({ x: [10, 11], h: [0, 2], z: [HALL_Z - 1, HALL_Z + 1] } as const);
/** The water's own rooms, as boxes [x0, x1), [z0, z1) with a floor: the hall and the barred room share a tide; the shaft
 *  joins it when its plug is dug; the well stands full of its own. */
export const WATER: Readonly<Record<'hall' | 'west' | 'shaft' | 'shelf' | 'well', Readonly<{ x: Span; z: Span; floor: number }>>> = Object.freeze({
  hall: { x: [-9, 10], z: [HALL_Z - 9, HALL_Z + 10], floor: 0 },
  west: { x: [-20, -9], z: [HALL_Z - 4, HALL_Z + 5], floor: MID },
  shaft: { x: [10, 15], z: [HALL_Z - 1, HALL_Z + 2], floor: 0 },
  shelf: { x: [15, 20], z: [HALL_Z - 1, HALL_Z + 2], floor: HIGH },
  well: { x: [-1, 2], z: [HALL_Z - 22, HALL_Z - 19], floor: 0 },
});
/** The well stands over its own ground, brimming under its lip: a swimmer at the top is a hop from the grass. */
export const WELL_FACE = LAND_H + 1.6;
