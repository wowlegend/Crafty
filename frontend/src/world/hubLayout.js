// The village at the Hearth (the world's origin), as data: its fire, its buildings and its people, where each stands and
// which way it looks (its small things, walls and lights: hubDressing.js). Pure, so it is the same on every load and
// nothing of it is saved.
//
// It is built round one fire. A player wakes in the middle of the square looking north, at the fire and the lodge behind
// it; the smith is to their right and the trader to their left, a family's house beyond each, the healer and the tower at
// their back, and the gate between those two on the road out.
//
// Coordinates are metres east (x) and south (z) of the origin. `yaw` turns a thing about Y so that its front (+Z in its
// own model) looks that way. render/villageGeometry.js sets the models out; world/homeAnchor.js levels the ground: it
// cuts a stone terrace under each of HUB_BUILDINGS and eases the land from all of them.

/** The square's middle and the fire's place (world/homeAnchor.js HEARTH_BRAZIER is the same point). */
export const HUB_FIRE = Object.freeze({ x: 0.5, z: -3.4 });

/** The yaw that turns a front at (x, z) to look at (tx, tz). */
const facing = (x, z, tx = 0.5, tz = 0.5) => Math.atan2(tx - x, tz - z);

/** The buildings, each on a terrace whose cells run HUB_PAD either side of `pos`. A cell covers [n, n + 1), so the
 *  terrace's middle, and the building, is half a metre past `pos`. */
export const HUB_BUILDINGS = [
  { kind: 'lodge', pos: [0, -13], rot: 0 },
  { kind: 'forge', pos: [12, -8], rot: facing(12, -8, 1.5, -2.5) },
  { kind: 'stall', pos: [-12, -7], rot: facing(-12, -7, -1.5, -2.5) },
  { kind: 'house', pos: [12, 1], rot: facing(12, 1, 0, 0.5) },
  { kind: 'farmhouse', pos: [-12, 2], rot: facing(-12, 2, 0, 1) },
  { kind: 'cabin', pos: [11, 11], rot: facing(11, 11, 0.5, 1.5) },       // the healer's cottage
  { kind: 'watchtower', pos: [-10, 11], rot: facing(-10, 11, 0.5, 1.5) }, // the warden's
];

// A person stands where they work, clear of every wall in HUB_WALLS (hubDressing.js), and looks to the square. By day they potter about
// their post in a circle of `roam` metres (game/npcRoutine.js), which must stay clear of the walls too.
export const HUB_NPC_ANCHORS = [
  { role: 'merchant', roam: 0.35, pos: [-11.4, -6.45], facing: facing(-12, -7, -1.5, -2.5) }, // behind his counter, under the awning
  { role: 'smith', roam: 0.3, pos: [12.3, -6.85], facing: facing(12, -8, 1.5, -2.5) },       // between her fire and her anvil
  { role: 'guide', roam: 1.0, pos: [-6.5, 9.1], facing: facing(-6.5, 9.1) },                 // at the foot of his tower
  { role: 'healer', roam: 0.8, pos: [8.5, 9.3], facing: facing(8.5, 9.3) },                  // at the end of her garden
];
