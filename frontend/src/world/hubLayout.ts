// Deterministic frontier-outpost layout around the Hearth (world origin). Pure data (no RNG, no
// state) so it regenerates identically every load — zero save data, capture-safe (the render group
// + NPC spawns are capture-suppressed). Buildings ring the raised plinth so the spawn vista reads as
// "a small settlement at the edge of the frontier", not a generic MMO town. Coords are world X/Z
// offsets from origin; the render group (render/HubRender.jsx) sits them on the HEARTH_Y grade and
// world/homeAnchor.ts flattens each footprint so they sit flush (no floating buildings).
/** The height every building's foot stands at: the stone cap (homeAnchor.ts HEARTH_Y, 51) and half a block. */
export const HUB_FOOT_Y = 51.5;
interface Building { kind: 'forge' | 'stall' | 'watchtower' | 'cabin'; pos: readonly [x: number, z: number]; rot: number }
export type BuildingKind = Building['kind'];
const TOWER = { kind: 'watchtower', pos: [-9, 12], rot: 0 } as const satisfies Building; // the guide's watchtower over the frontier (SW)
export const HUB_BUILDINGS: readonly Building[] = [
  { kind: 'forge', pos: [10, -8], rot: 0.4 },        // the smith's forge (NE)
  { kind: 'stall', pos: [-11, -6], rot: -0.5 },      // the merchant's market stall (NW)
  TOWER,
  { kind: 'cabin', pos: [12, 9], rot: -0.3 },        // the healer's herb cabin (SE)
];
/** The great broken ring before the pad, straight ahead of where a player starts (missions/mend/ring.ts): its middle and foot,
 *  and how far out from it the ground is level and is bare earth. */
export const HOME_RING = Object.freeze({ x: 0, y: HUB_FOOT_Y + 0.55, z: -17, level: 8.5, bare: 7.6 });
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
/** Who keeps the outpost, and where each stands. */
export type NeighbourRole = 'merchant' | 'smith' | 'guide' | 'healer';
export const HUB_NPC_ANCHORS: readonly { role: NeighbourRole; pos: readonly [x: number, z: number]; facing: number }[] = [
  { role: 'merchant', pos: [-9, -5], facing: -0.5 }, // by the stall
  { role: 'smith', pos: [8, -7], facing: 0.4 },      // by the forge
  { role: 'guide', pos: [-7, 10], facing: 0.2 },     // by the watchtower
  { role: 'healer', pos: [10, 8], facing: -0.3 },    // by the cabin
];
