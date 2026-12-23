// shipRig.js: where the ship's spars and sails hang, in her own space (shipShape.js), shared by her model
// (scripts/art/ship/) and by the cloth (sailCloth.js) and lines (ShipBody.jsx) that are moved each frame. Pure.

export const RIG = Object.freeze({
  /** The boom: the height of its middle over the water, its length from the mast's middle, where its sheet holds it. */
  boom: Object.freeze({ y: 5.66, length: 9.55, sheet: 8.7, swing: 35 * Math.PI / 180 }),
  /** The gaff: its jaws' height and its slope with the sail set, its length, where its halyards hold it. */
  gaff: Object.freeze({ y: 10.45, slope: 0.6, length: 6.5, halyards: Object.freeze([2.6, 5.7]), head: 14.7 }),
  /** The square topsail before the mast: the height of its foot's corners and its head, half its width at each. */
  top: Object.freeze({ z: -2.02, y0: 11.55, y1: 14.15, w0: 2.6, w1: 1.95, roach: 1.05 }),
  /** The jib: its three corners. */
  jib: Object.freeze({ tack: Object.freeze([0, 4.12, -12.1]), head: Object.freeze([0, 10.7, -2.35]), clew: Object.freeze([0, 4.95, -2.95]), sheet: Object.freeze([2.5, 2.4, -1.15]) }),
  sprit: Object.freeze({ root: Object.freeze([0, 2.68, -8.5]), tip: Object.freeze([0, 4.05, -12.75]) }),
  flag: Object.freeze({ top: 16.55, height: 0.95, length: 3.1 }),
  /** Where the shrouds come down to her side, along her. */
  shrouds: Object.freeze([-3.1, -2.25, -1.4]),
  /** The ring in the quarterdeck that the mainsheet comes down to. */
  sheetRing: Object.freeze([0, 3.0, 7.75]),
});

const solid = (id, x, z, h) => Object.freeze({ id, x: Object.freeze(x), z: Object.freeze(z), h });
/** What stands on her decks: x and z from and to, and how high over its deck. The model is built from these. */
export const SOLIDS = Object.freeze([
  solid('barrel-1', [1.72, 2.32], [-4.18, -3.58], 0.84),
  solid('barrel-2', [1.8, 2.4], [-3.52, -2.92], 0.84),
  solid('crate', [-2.38, -1.72], [-4.2, -3.54], 0.95),
  solid('barrel-3', [1.32, 1.88], [7.3, 7.86], 0.72),
  solid('chest', [-1.95, -1.15], [7.36, 7.84], 0.54),
  solid('shot', [1.1, 1.48], [-7.38, -6.8], 0.36),
  solid('wheel-stand', [-0.28, 0.28], [4.1, 4.52], 1.38),
  solid('gun-post', [-0.3, 0.3], [-7.2, -6.6], 0.95),
  solid('quarter-rail', [-1.22, 1.22], [3.19, 3.33], 0.85),
  solid('fore-rail-starboard', [0.75, 2.4], [-4.73, -4.59], 0.85),
  solid('fore-rail-port', [-2.4, -0.75], [-4.73, -4.59], 0.85),
  solid('stair-rail-starboard', [1.08, 1.22], [1.15, 3.2], 0.9),
  solid('stair-rail-port', [-1.22, -1.08], [1.15, 3.2], 0.9),
]);
/** Coils of rope lying on the planks, low enough to step over: x, z, how far they spread. */
export const COILS = Object.freeze([[-1.3, -7.2, 0.24], [2.18, 5.2, 0.2], [-2.2, 0.95, 0.19]]);
