// plan.ts — the Mirror Shrine's rooms and where its parts stand, in the site's local frame (missions/sites.ts): +z is the way
// home and the front door, h is metres over the floor. Pure data, as missions/bell/plan.ts is.
//
//   the porch (z 14) -> the first room: a lens in the west wall throws a beam east, one mirror stands in it
//   the long room: three mirrors round a pillar, an eye in the east wall (the hand mirror's chest behind it), and over the
//   north door an eye no standing mirror can reach
//   the court: dark but for one shaft of light from the roof, and what lives in it
//   the last room: the treasure, and the door out onto the mountain's back
import { BLOCK_ID } from '../../world/blockIds.js';
import { AIR, box, room, rasterize, type Blueprint } from '../blueprint.ts';
import type { Local } from '../types.ts';

const T = BLOCK_ID.tidestone;

/** The beam runs this high over the floor: a hand's height, the middle of the second cell. */
export const BEAM_H = 1.5;

const BOUNDS = { x: [-15, 21], h: [-3, 17], z: [-40, 20] } as const;

const column = (x: number, z: number, top: number) => box(T, [x, x + 1], [0, top], [z, z + 1]);

const ROOMS = [
  // One slab under it all, so no gap shows where the hilltop dips, and steps down to the grass.
  box(T, [-14, 20], [-3, -1], [-39, 16]),
  box(T, [-4, 4], [-3, -1], [17, 18]),
  // The first room.
  ...room(T, [-6, 6], [0, 6], [3, 12], 1),
  box(AIR, [-1, 1], [0, 3], [13, 13]),
  // The long room.
  ...room(T, [-11, 11], [0, 6], [-9, 0], 1),
  box(T, [-7, 7], [0, 7], [1, 2]),
  box(AIR, [-1, 1], [0, 3], [1, 2]),
  box(T, [5, 6], [0, 6], [-6, -2]),
  // The hand mirror's room, east.
  ...room(T, [14, 18], [0, 4], [-9, -5], 1),
  box(T, [12, 13], [0, 5], [-10, -4]),
  box(AIR, [12, 13], [0, 3], [-9, -7]),
  // The court, taller and dark.
  ...room(T, [-11, 11], [0, 10], [-27, -12], 1),
  box(T, [-12, 12], [0, 7], [-11, -10]),
  box(AIR, [-1, 1], [0, 3], [-11, -10]),
  ...[[-7, -16], [6, -16], [-7, -24], [6, -24]].map(([x, z]) => column(x, z, 10)),
  // The last room and the way out onto the ledge.
  ...room(T, [-5, 5], [0, 5], [-36, -30], 1),
  box(T, [-6, 6], [0, 6], [-29, -28]),
  box(AIR, [-1, 1], [0, 3], [-29, -28]),
  box(AIR, [-1, 1], [0, 3], [-37, -37]),
  // The sun mirror's frame over the first room, the mark the shrine is known by from the foot of the mountain.
  box(T, [-5, 5], [7, 7], [5, 9]),
  box(T, [-5, -4], [8, 15], [6, 8]), box(T, [4, 5], [8, 15], [6, 8]), box(T, [-4, 4], [15, 16], [6, 8]), box(T, [-1, 1], [17, 17], [7, 7]),
  // The porch, and the court's stepped roof.
  column(-5, 15, 5), column(4, 15, 5), box(T, [-6, 6], [6, 6], [14, 17]),
  ...[0, 1, 2, 3].map((k) => box(T, [-6 + k * 2, 6 - k * 2], [12 + Math.min(k, 2), 12 + Math.min(k, 2)], [-24 + k * 2, -15 - k * 2])),
];

let plan: Blueprint | null = null;
export function mirrorPlan() {
  plan ||= rasterize(ROOMS, BOUNDS);
  return plan;
}

const at = (x: number, h: number, z: number): Readonly<Local> => Object.freeze({ x, h, z });
/** A way through a wall, and which way the wall runs. */
export interface Door { readonly at: Readonly<Local>; readonly across: 'x' | 'z'; readonly width: number; readonly height: number }
const door = (x: number, z: number, across: Door['across'] = 'x'): Door => Object.freeze({ at: at(x, 0, z), across, width: 3, height: 4 });

/** The great sun mirror in its frame on the roof: the one no blow turns. */
export const SUN_MIRROR = Object.freeze({ at: at(0.5, 11.5, 7.5), radius: 2.5 });
/** The gold sun over it (Beacon.tsx). The mountain's shoulder hides anything lower than about 40 m from its foot. */
export const BEACON = Object.freeze({ h: 44, radius: 3.6 });

/** Where light comes from: the lens in the west wall, and the shaft that falls through the court's roof. */
export const LENS = Object.freeze({ at: at(-5.9, BEAM_H, 8.5), dir: Object.freeze({ x: 1, h: 0, z: 0 }) });
export const SHAFT = Object.freeze({ at: at(0.5, 10.9, -19.5), dir: Object.freeze({ x: 0, h: -1, z: 0 }) });

/** The standing mirrors, and the turn each is found at (beam.ts TURNS). */
export type MirrorKey = 'a' | 'b' | 'c' | 'd';
export const MIRRORS: Readonly<Record<MirrorKey, { readonly at: Readonly<Local>; readonly turn: number }>> = Object.freeze({
  a: Object.freeze({ at: at(0.5, BEAM_H, 8.5), turn: 2 }),
  b: Object.freeze({ at: at(0.5, BEAM_H, -3.5), turn: 0 }),
  c: Object.freeze({ at: at(-8.5, BEAM_H, -3.5), turn: 1 }),
  d: Object.freeze({ at: at(-8.5, BEAM_H, -7.5), turn: 2 }),
});
export const MIRROR_KEYS = Object.freeze(Object.keys(MIRRORS)) as readonly MirrorKey[];

/** The sleeping doors: each has an eye, and wakes when the light falls on it. */
export type DoorKey = 'first' | 'hand' | 'court';
export const DOORS: Readonly<Record<DoorKey, { readonly door: Door; readonly eye: Readonly<Local> }>> = Object.freeze({
  first: Object.freeze({ door: door(0.5, 2.4), eye: at(0.5, BEAM_H, 2.95) }),
  hand: Object.freeze({ door: door(12.4, -7.5, 'z'), eye: at(11.95, BEAM_H, -7.5) }),
  court: Object.freeze({ door: door(0.5, -9.6), eye: at(0.5, 5.4, -8.95) }),
});
/** The door behind the court's keeper, and the way out: one opens when it falls, one when the treasure is taken. */
export const PAST = door(0.5, -27.6);
export const OUT = door(0.5, -36.6);

export const POWER_CHEST = at(17, 0, -6.5);
export const TREASURE = at(0.5, 0, -33.5);
/** Where the keeper of the court wakes, and the floor of its dark. */
export const KEEPER = at(0.5, 0, -24.5);
export const COURT = Object.freeze({ x: [-11, 12], z: [-27, -11] } as const);
