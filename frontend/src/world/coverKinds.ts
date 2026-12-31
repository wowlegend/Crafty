// Everything that stands or lies on the land besides grass, by number: the terrain worker places kinds
// (world/coverProps.ts), the renderer models them (render/coverModels.ts). Append at the end: a kind's number is the
// index into this list on both sides of the worker.
//
// `lod` is where the light model takes over (small ones each by its own distance, the rest by the chunk, so up to a chunk further) and `reach` where the last one has shrunk away, metres at the high tier;
// `share` marks a kind a lower tier may thin (small and many); `casts` one whose shadow is worth drawing,
// `drape` one that lies on the ground and follows it corner by corner.
const kind = <const N extends string>(name: N, lod: number, reach: number, more: { share?: boolean; casts?: boolean; drape?: boolean } = {}) => Object.freeze({ name, lod, reach, share: false, casts: false, drape: false, ...more });

export const COVER_KINDS = Object.freeze([
  kind('daisy', 10, 46, { share: true }),
  kind('poppy', 12, 60, { share: true }),
  kind('bluebell', 10, 46, { share: true }),
  kind('buttercup', 9, 42, { share: true }),
  kind('lupin', 12, 76),
  kind('crocus', 6, 40, { share: true }),
  kind('moonbell', 16, 76),
  kind('fern', 9, 56, { share: true }),
  kind('broadleaf', 14, 70, { casts: true }),
  kind('bush', 12, 80, { casts: true }),
  kind('rosebush', 12, 80, { casts: true }),
  kind('sapling', 12, 80, { casts: true }),
  kind('clover', 5, 26, { share: true, drape: true }),
  kind('litter', 6, 34, { share: true, drape: true }),
  kind('toadstool', 9, 44),
  kind('browncap', 6, 34, { share: true }),
  kind('log', 16, 80, { casts: true }),
  kind('stump', 14, 64, { casts: true }),
  kind('boulderA', 15, 90, { casts: true }),
  kind('boulderB', 15, 90, { casts: true }),
  kind('slab', 15, 90, { casts: true }),
  kind('pebbles', 6, 34, { share: true, drape: true }),
  kind('saguaro', 26, 90, { casts: true }),
  kind('barrel', 12, 60, { casts: true }),
  kind('pricklypear', 12, 70, { casts: true }),
  kind('dryshrub', 10, 60, { share: true }),
  kind('bones', 16, 80, { casts: true }),
  kind('driftwood', 14, 70, { casts: true }),
  kind('shells', 5, 24, { share: true, drape: true }),
  kind('reeds', 12, 70),
  kind('lilypads', 12, 60),
  kind('plume', 12, 74, { share: true }),
  kind('campion', 10, 50, { share: true }),
  kind('banana', 18, 90, { casts: true }),
  kind('treefern', 20, 96, { casts: true }),
  // Under the sea (world/seaBed.ts), where nothing is seen past some 40 m.
  kind('kelp', 10, 48, { share: true }),
  kind('eelgrass', 9, 34, { share: true }),
  kind('staghorn', 7, 48),
  kind('seafan', 7, 46),
  kind('braincoral', 7, 48),
  kind('tablecoral', 14, 52),
  kind('spongetubes', 9, 44),
  kind('anemone', 6, 32, { share: true }),
  kind('starfish', 7, 24),
  // On cliffs (world/cliffSide.ts).
  kind('ivy', 12, 84),
  kind('cushion', 9, 66, { share: true }),
  kind('rockpine', 20, 108, { casts: true }),
  // The desert's other two saguaros (render/coverModels.ts).
  kind('saguaroOld', 34, 120, { casts: true }),
  kind('saguaroYoung', 22, 80, { casts: true }),
]);
export type CoverName = (typeof COVER_KINDS)[number]['name'];
export const COVER_KIND = Object.freeze(Object.fromEntries(COVER_KINDS.map((k, i) => [k.name, i]))) as Readonly<Record<CoverName, number>>;

/** How high a kelp stands, its highest blade included, metres at scale 1. */
export const KELP_TALL = 5;

/** Floats a placed thing: x, y, z, scale; yaw, lean x, lean z (the axis it stands along), seed; tint r, g, b (linear), cap. */
export const PROP_STRIDE = 12;

/** The cell whose edit, air recorded where air is, says that what lay on a column is broken (world/breakThings.ts): the first over its
 *  ground, whose height at the column's middle is `height`. */
export const brokenAt = (height: number) => Math.floor(height - 0.5) + 1;
