// The village at the Hearth (the world's origin), as data: its fire, its buildings and its people, where each stands and
// which way it looks (its small things, walls and lights: hubDressing.js). Pure, so it is the same on every load and
// nothing of it is saved.
//
// It is built round one fire. A player wakes in the middle of the square looking north, at the fire and the great broken
// ring behind it; the smith and a family's house are to their right, the trader and the lodge to their left, the healer
// and the tower at their back, and the gate between those two on the road out.
//
// Coordinates are metres east (x) and south (z) of the origin. `yaw` turns a thing about Y so that its front (+Z in its
// own model) looks that way. render/villageGeometry.js sets the models out; world/homeAnchor.js levels the ground: it
// cuts a stone terrace under each of HUB_BUILDINGS and eases the land from all of them.

import type { Flat } from '../types/place.ts';

/** The square's middle and the fire's place (world/homeAnchor.js HEARTH_BRAZIER is the same point). */
export const HUB_FIRE = Object.freeze({ x: 0.5, z: -3.9 });

/** The yaw that turns a front at (x, z) to look at (tx, tz). */
const facing = (x: number, z: number, tx = 0.5, tz = 0.5) => Math.atan2(tx - x, tz - z);

/** The height the watchtower's foot stands at: the stone cap (homeAnchor.js HEARTH_Y, 51) and half a block. */
export const HUB_FOOT_Y = 51.5;

/** What stands on a terrace of the village; `off` is how far past `pos` its middle is, half a metre where not said. */
interface Building { kind: 'forge' | 'stall' | 'house' | 'lodge' | 'cabin' | 'watchtower'; pos: readonly [x: number, z: number]; rot: number; off?: number }
export type BuildingKind = Building['kind'];
const TOWER = { kind: 'watchtower', pos: [-9, 12], rot: 0, off: 0 } as const satisfies Building; // the warden's, over the frontier
/** The buildings, each on a terrace whose cells run HUB_PAD either side of `pos`. A cell covers [n, n + 1), so the
 *  terrace's middle, and the building, is half a metre past `pos`; the watchtower stands on `pos` itself (`off` 0), where
 *  its ladder, its board and the wind before it have always been. */
export const HUB_BUILDINGS: readonly Building[] = [
  { kind: 'forge', pos: [12, -8], rot: facing(12, -8, 1.5, -2.5) },
  { kind: 'stall', pos: [-12, -7], rot: facing(-12, -7, -1.5, -2.5) },
  { kind: 'house', pos: [12, 1], rot: facing(12, 1, 0, 0.5) },
  { kind: 'lodge', pos: [-13, 2], rot: facing(-13, 2, 0, 1.2) },
  { kind: 'cabin', pos: [11, 11], rot: facing(11, 11, 0.5, 1.5) },       // the healer's cottage
  TOWER,
];

/** A building's middle in the world. */
export const standsAt = (b: Pick<Building, 'pos' | 'off'>) => ({ x: b.pos[0] + (b.off ?? 0.5), z: b.pos[1] + (b.off ?? 0.5) });

/** The great broken ring (missions/mend/ringStone.ts) before the pad, straight ahead of where a player starts: its middle and
 *  foot, the foot `over` the level ground it stands on. */
export const RING_AHEAD = Object.freeze({ x: 0, y: HUB_FOOT_Y + 0.55, z: -17, over: 0.55 });
/** Where it stands in this world, and how far out from it the ground is level and is bare earth. Moved only by
 *  world/ringSpot.ts standRing, as a world loads; `yaw` turns its front to the Hearth. */
export const HOME_RING = Object.seal({ x: RING_AHEAD.x, y: RING_AHEAD.y, z: RING_AHEAD.z, yaw: 0, level: 8.5, bare: 7.6 });
/**
 * The watchtower as it is climbed (scripts/art/build-building.py watchtower builds it to these measures), in the world:
 * the building's foot `y`, its floor's height over it, the ladder up the side the Hearth sees, and the board out over the
 * drop to the west, `tip` its end.
 */
export const WATCHTOWER = (() => {
  const [x, z] = TOWER.pos;
  const y = HUB_FOOT_Y, floor = 6.2;
  return {
    x, y, z, floor, half: 1.65,
    ladder: { x, y, z: z - 1.74, ox: 0, oz: -1, top: floor },
    tip: { x: x - 3.97, z },
  } as const;
})();

/** Where the first chest of a new game lies: beside the road out, past the gate. */
export const FIRST_CHEST: Readonly<Flat> = { x: 5.7, z: 15.6 };

/** Who keeps the outpost. */
export type NeighbourRole = 'merchant' | 'smith' | 'guide' | 'healer';
// A person stands where they work, clear of every wall in HUB_WALLS (hubDressing.js), and looks to the square. By day they
// take a lap by their post, `roam` metres about a point that far south of it (game/npcRoutine.js), clear of the walls too.
export const HUB_NPC_ANCHORS: readonly { role: NeighbourRole; roam: number; pos: readonly [x: number, z: number]; facing: number }[] = [
  { role: 'merchant', roam: 0.35, pos: [-11.4, -6.45], facing: facing(-12, -7, -1.5, -2.5) }, // behind his counter, under the awning
  { role: 'smith', roam: 0.3, pos: [12.3, -6.85], facing: facing(12, -8, 1.5, -2.5) },       // between her fire and her anvil
  { role: 'guide', roam: 1.0, pos: [-6.1, 9.0], facing: facing(-6.1, 9.0) },                 // at the foot of his tower
  { role: 'healer', roam: 0.8, pos: [8.5, 9.3], facing: facing(8.5, 9.3) },                  // at the end of her garden
];
