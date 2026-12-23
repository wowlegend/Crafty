// Deterministic frontier-outpost layout around the Hearth (world origin). Pure data (no RNG, no
// state) so it regenerates identically every load — zero save data, capture-safe (the render group
// + NPC spawns are capture-suppressed). Buildings ring the raised plinth so the spawn vista reads as
// "a small settlement at the edge of the frontier", not a generic MMO town. Coords are world X/Z
// offsets from origin; the render group (render/HubRender.jsx) sits them on the HEARTH_Y grade and
// world/homeAnchor.js flattens each footprint so they sit flush (no floating buildings).
/** The height every building's foot stands at: the stone cap (homeAnchor.js HEARTH_Y, 51) and half a block. */
export const HUB_FOOT_Y = 51.5;
export const HUB_BUILDINGS = [
  { kind: 'forge', pos: [10, -8], rot: 0.4 },        // the smith's forge (NE)
  { kind: 'stall', pos: [-11, -6], rot: -0.5 },      // the merchant's market stall (NW)
  { kind: 'watchtower', pos: [-9, 12], rot: 0 },     // the guide's watchtower over the frontier (SW)
  { kind: 'cabin', pos: [12, 9], rot: -0.3 },        // the healer's herb cabin (SE)
];
/** The great broken ring (missions/mend/ring.ts) before the pad, straight ahead of where a player starts: its middle and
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
  const { pos: [x, z] } = HUB_BUILDINGS.find((b) => b.kind === 'watchtower');
  const y = HUB_FOOT_Y, floor = 6.2;
  return Object.freeze({
    x, y, z, floor, half: 1.65,
    ladder: Object.freeze({ x, y, z: z - 1.74, ox: 0, oz: -1, top: floor }),
    tip: Object.freeze({ x: x - 3.97, z }),
  });
})();
export const HUB_NPC_ANCHORS = [
  { role: 'merchant', pos: [-9, -5], facing: -0.5 }, // by the stall
  { role: 'smith', pos: [8, -7], facing: 0.4 },      // by the forge
  { role: 'guide', pos: [-7, 10], facing: 0.2 },     // by the watchtower
  { role: 'healer', pos: [10, 8], facing: -0.3 },    // by the cabin
];
