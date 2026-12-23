// The village at the Hearth (the world's origin), as data: what stands where, which way it looks, what of it is solid
// and what of it gives light. Pure (no RNG, no state), so it is the same on every load and nothing of it is saved.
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

// A person stands where they work, clear of every wall in HUB_WALLS, and looks to the square. By day they potter about
// their post in a circle of `roam` metres (game/npcRoutine.js), which must stay clear of the walls too.
export const HUB_NPC_ANCHORS = [
  { role: 'merchant', roam: 0.35, pos: [-11.4, -6.45], facing: facing(-12, -7, -1.5, -2.5) }, // behind his counter, under the awning
  { role: 'smith', roam: 0.3, pos: [12.3, -6.85], facing: facing(12, -8, 1.5, -2.5) },       // between her fire and her anvil
  { role: 'guide', roam: 1.0, pos: [-6.5, 9.1], facing: facing(-6.5, 9.1) },                 // at the foot of his tower
  { role: 'healer', roam: 0.8, pos: [8.5, 9.3], facing: facing(8.5, 9.3) },                  // at the end of her garden
];

/**
 * The small things: { kind (a mesh of building-props.glb), at: [x, z], yaw? }, or a string of flags { kind, from, to }. They stand
 * on the drawn ground wherever it is.
 */
export const HUB_PROPS = [
  // lanterns: the square's corners, the fire's sides, the road out
  { kind: 'lamp', at: [-6.3, -6.2], yaw: 0.9 }, { kind: 'lamp', at: [7.2, -6.2], yaw: 2.4 },
  { kind: 'lamp', at: [-6.3, 7.1], yaw: -0.8 }, { kind: 'lamp', at: [7.2, 7.1], yaw: -2.4 },
  { kind: 'lamp', at: [-1.7, 14.8], yaw: 0.2 }, { kind: 'lamp', at: [3.4, 18.8], yaw: 3.3 },
  // the gate, the sign, the banners either side of the lodge's steps
  { kind: 'gate', at: [0.5, 11.1], yaw: 0 }, { kind: 'sign', at: [3.9, 12.5], yaw: 0.5 },
  { kind: 'banner', at: [-3.9, -7.5], yaw: 0.25 }, { kind: 'banner', at: [4.9, -7.5], yaw: -0.25 },
  // bunting, strung from one post to another: [x, z, metres up] at each end
  { kind: 'bunting', from: [-6.3, -6.2, 3.0], to: [-3.9, -7.4, 4.5] }, { kind: 'bunting', from: [-3.9, -7.4, 4.6], to: [4.9, -7.4, 4.6] },
  { kind: 'bunting', from: [4.9, -7.4, 4.5], to: [7.2, -6.2, 3.0] }, { kind: 'bunting', from: [-6.3, 7.1, 3.0], to: [-2.2, 11.1, 3.5] },
  { kind: 'bunting', from: [3.2, 11.1, 3.5], to: [7.2, 7.1, 3.0] },
  // seats about the fire, its south side left open
  { kind: 'bench', at: [-2.9, -4.6], yaw: 1.4 }, { kind: 'bench', at: [3.9, -4.6], yaw: -1.4 },
  // the square's working corners
  { kind: 'well', at: [-4.4, 4.4], yaw: 0.5 }, { kind: 'cart', at: [5.2, 4.9], yaw: 2.5 },
  { kind: 'flowers', at: [-2.3, 6.9], yaw: 0.2 }, { kind: 'flowers', at: [3.2, 7], yaw: -0.3 },
  { kind: 'flowers', at: [-3.6, -8.6], yaw: 0.1 }, { kind: 'flowers', at: [4.6, -8.6], yaw: -0.2 },
  { kind: 'woodpile', at: [7.1, -11.6], yaw: 0.5 }, { kind: 'woodpile', at: [-5.8, -12.8], yaw: 1.45 },
  { kind: 'barrel', at: [7.1, -9.8] }, { kind: 'barrel', at: [-7.7, -9.7] }, { kind: 'barrel', at: [-7.1, -10.4] },
  { kind: 'crate', at: [-8.9, -3.2], yaw: 0.4 }, { kind: 'crate', at: [-8, -3.5], yaw: 1.1 }, { kind: 'barrel', at: [10.1, -3.2] },
  { kind: 'crate', at: [-6.6, 13.8], yaw: 0.3 }, { kind: 'washing', at: [15.4, 6.2], yaw: 1.1 },
  // fences: the cottages' gardens and the bank behind the lodge
  { kind: 'fence', at: [8.2, 13.4], yaw: 1.2 }, { kind: 'fence', at: [9.3, 15.3], yaw: 0.75 }, { kind: 'fence', at: [11.2, 16.4], yaw: 0.15 }, { kind: 'fence', at: [13.4, 16.3], yaw: -0.2 },
  { kind: 'fence', at: [-15.9, 0.2], yaw: 1.5 }, { kind: 'fence', at: [-16, 2.4], yaw: 1.6 }, { kind: 'fence', at: [-15.8, 4.6], yaw: 1.75 }, { kind: 'fence', at: [-14.8, 6.5], yaw: 2.4 },
  { kind: 'fence', at: [16.4, -1], yaw: 1.55 }, { kind: 'fence', at: [16.4, 1.2], yaw: 1.6 }, { kind: 'fence', at: [16.2, 3.4], yaw: 1.7 },
  // stepping stones: gate to road, square to each door
  ...[[0.4, 9.3], [0.9, 10.4], [0.2, 11.5], [0.8, 12.6], [0.3, 13.7], [1, 14.8], [0.7, 16], [1.4, 17.1], [1.3, 18.3], [2, 19.4], [2.2, 20.6],
    [8.6, 2], [-7.9, 1.9], [-7.8, 3], [8.7, 0.9], [7.9, 8.1], [8.7, 9.7], [-6.4, 8.3], [-6.9, 9.5], [9, -5.5]]
    .map((at, i) => ({ kind: i % 3 ? 'step' : 'step2', at, yaw: i * 1.7 })),
];

/**
 * What stops a body, in each building's own frame: boxes { at: [x, y, z] (their middle), half: [x, y, z], yaw? }, y from
 * the terrace's top. Open sheds and awnings have only their posts, hearth and counter: a roof you can walk under is air.
 */
export const HUB_WALLS = {
  lodge: [{ at: [0, 1.4, 0], half: [4.4, 1.9, 2.85] }, { at: [0, 4.9, 0], half: [4.6, 0.65, 1.6] }, { at: [0, 0.0, 3.6], half: [4.4, 0.44, 0.95] },
    { at: [-4.2, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [-1.75, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [1.75, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [4.2, 1.4, 4.25], half: [0.2, 1.1, 0.2] }],
  forge: [{ at: [0, 1.0, -2.3], half: [3.1, 1.3, 0.28] }, { at: [-2.9, 0.9, -1.1], half: [0.26, 1.6, 1.3] }, { at: [2.9, 0.4, -1.5], half: [0.26, 0.7, 0.9] },
    { at: [0, 0.4, -1.1], half: [1.55, 0.6, 0.95] }, { at: [0, 2.9, -1.6], half: [0.75, 1.1, 0.6] }, { at: [-2.05, 0.2, 0.9], half: [0.4, 0.42, 0.78] }, { at: [0.9, 0.35, 1.15], half: [0.3, 0.5, 0.2] },
    { at: [-2.9, 1.2, 2.3], half: [0.22, 1.5, 0.22] }, { at: [2.9, 1.2, 2.3], half: [0.22, 1.5, 0.22] }],
  stall: [{ at: [0, 0.4, 1.0], half: [2.4, 0.64, 0.42] }, { at: [-2.1, 0.4, 0], half: [0.4, 0.64, 1.0] }, { at: [2.1, 0.4, -0.45], half: [0.4, 0.64, 0.5] },
    { at: [-0.9, 0.5, -1.2], half: [0.9, 0.75, 0.42] }, { at: [0.8, 0.3, -1.25], half: [0.5, 0.45, 0.45] }, { at: [-2.95, 0.2, 1.3], half: [0.34, 0.42, 0.34] }, { at: [2.95, 0.25, 0.7], half: [0.38, 0.47, 0.38] }],
  watchtower: [{ at: [0, 2.0, 0], half: [2.05, 2.4, 1.35] }, { at: [0, 2.0, 0], half: [1.35, 2.4, 2.05] }, { at: [0, 6.6, 0], half: [1.65, 1.95, 1.65] }],
};
const COTTAGE = [{ at: [0, 1.2, 0], half: [2.7, 1.7, 2.15] }, { at: [0, 3.9, 0], half: [2.75, 0.6, 1.0] }, { at: [0.95, -0.05, 2.6], half: [0.95, 0.36, 0.4] }];
HUB_WALLS.cabin = COTTAGE;
HUB_WALLS.house = [...COTTAGE, { at: [-1.35, 0.35, 2.62], half: [0.8, 0.55, 0.42] }, { at: [2.2, 0.3, 2.45], half: [0.34, 0.5, 0.34] }];
HUB_WALLS.farmhouse = [...COTTAGE, { at: [2.35, 0.1, 2.5], half: [0.34, 0.45, 0.34] }];

/** The same for the small things that are more than a step high, or that a body would show it had walked through. */
export const HUB_PROP_WALLS = {
  lamp: [{ at: [0, 1.2, 0], half: [0.16, 1.5, 0.16] }], banner: [{ at: [0, 1.5, 0], half: [0.16, 1.8, 0.16] }],
  gate: [{ at: [-2.1, 1.6, 0], half: [0.42, 1.9, 0.4] }, { at: [2.1, 1.6, 0], half: [0.42, 1.9, 0.4] }],
  sign: [{ at: [0, 0.9, 0], half: [0.12, 1.2, 0.12] }], bench: [{ at: [0, 0.2, 0], half: [0.95, 0.33, 0.26] }],
  well: [{ at: [0, 0.35, 0], half: [0.98, 0.5, 0.7] }, { at: [0, 0.35, 0], half: [0.7, 0.5, 0.98] }],
  cart: [{ at: [0, 0.55, 0], half: [1.2, 0.72, 0.72] }], woodpile: [{ at: [0, 0.45, 0], half: [1.1, 0.7, 0.42] }],
  barrel: [{ at: [0, 0.4, 0], half: [0.34, 0.55, 0.34] }], crate: [{ at: [0, 0.3, 0], half: [0.38, 0.45, 0.38] }],
  fence: [{ at: [0, 0.4, -0.04], half: [1.08, 0.6, 0.1] }], flowers: [{ at: [0, 0.05, 0], half: [0.72, 0.16, 0.5] }],
};

/** The lights that fall on the village after dark, in each thing's own frame: { at, reach (metres), power }. A window's
 *  is the warm patch it throws. render/villageGeometry.js paints them onto the walls and the paving. */
export const HUB_LIGHTS = {
  lodge: [{ at: [-1.6, 2.2, 3.3], reach: 6, power: 1.2 }, { at: [1.6, 2.2, 3.3], reach: 6, power: 1.2 }, { at: [-2.7, 1.9, 3.3], reach: 5, power: 0.7 }, { at: [2.7, 1.9, 3.3], reach: 5, power: 0.7 }, { at: [0, 4.0, 5.2], reach: 5, power: 0.6 }],
  forge: [{ at: [0, 1.6, -0.6], reach: 7, power: 2.0 }, { at: [0, 2.2, 2.3], reach: 5.5, power: 1.0 }],
  stall: [{ at: [-1.2, 2.2, 1.5], reach: 6, power: 1.2 }, { at: [1.2, 2.2, 1.5], reach: 6, power: 1.2 }],
  watchtower: [{ at: [0, 10.4, 0], reach: 8, power: 2.0 }, { at: [1.0, 1.9, 2.7], reach: 5, power: 1.0 }],
  cabin: [{ at: [2.05, 2.0, 2.6], reach: 5.5, power: 1.2 }, { at: [-1.05, 1.6, 2.7], reach: 4.5, power: 0.8 }],
  lamp: [{ at: [0.78, 2.4, 0], reach: 7.5, power: 1.5 }],
  gate: [{ at: [-1.55, 2.3, 0], reach: 6, power: 1.1 }, { at: [1.55, 2.3, 0], reach: 6, power: 1.1 }],
};
HUB_LIGHTS.house = HUB_LIGHTS.cabin;
HUB_LIGHTS.farmhouse = HUB_LIGHTS.cabin;

/** Where smoke leaves a roof, in the building's frame, and how much of it (1 a cooking fire). */
export const HUB_SMOKE = {
  lodge: { at: [2.7, 8.2, -1.2], size: 1.1 }, forge: { at: [0, 7.1, -1.75], size: 1.3 }, cabin: { at: [-1.4, 6.4, -0.85], size: 0.7 }, farmhouse: { at: [-1.4, 6.4, -0.85], size: 0.7 },
};
