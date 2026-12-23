/** Where the Sunken Bell may stand: its fields are missions/sites.js's to explain. */
export const BELL_SITE = Object.freeze({
  id: 'bell', salt: 0,
  /** Metres from the Hearth: far enough to be a walk, near enough to see from the pad. */
  rings: Object.freeze([150, 170, 190, 215, 245]),
  box: Object.freeze({ x0: -24, x1: 20, z0: -47, z1: 9 }),
  rise: 0, blend: 18, bare: -Infinity,
  /** The bowl over the buried stair: flat to `flat` metres, back at the land's height by `rim`. */
  bowl: Object.freeze({ depth: 3, flat: 6, rim: 14 }),
  /** Round these local points no tree stands: the well's mouth. */
  clear: Object.freeze([Object.freeze({ x: 0.5, z: -41.5, r: 6 })]),
  /** The rooms' floor lies this far under the land, and the sea's level must stay under it. */
  depth: 24,
  minY: 54, maxY: 66,
});
