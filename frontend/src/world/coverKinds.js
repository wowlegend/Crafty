// Everything that stands or lies on the land besides grass, by number: the terrain worker places kinds
// (world/coverProps.js), the renderer models them (render/coverModels.js). Append at the end: a kind's number is the
// index into this list on both sides of the worker.
//
// `lod` is where the light model takes over and `reach` where the last one has shrunk away, metres at the high tier;
// `share` marks a kind a lower tier may thin (small and many); `casts` one whose shadow is worth drawing.
const kind = (name, lod, reach, more = {}) => Object.freeze({ name, lod, reach, share: false, casts: false, ...more });

export const COVER_KINDS = Object.freeze([
  kind('daisy', 14, 46, { share: true }),
  kind('poppy', 16, 60, { share: true }),
  kind('bluebell', 14, 46, { share: true }),
  kind('buttercup', 12, 42, { share: true }),
  kind('lupin', 18, 76),
  kind('crocus', 12, 40, { share: true }),
  kind('moonbell', 16, 76),
  kind('fern', 16, 56, { share: true }),
  kind('broadleaf', 18, 66),
  kind('bush', 20, 80, { casts: true }),
  kind('rosebush', 20, 80, { casts: true }),
  kind('sapling', 20, 80, { casts: true }),
  kind('clover', 10, 26, { share: true }),
  kind('litter', 12, 34, { share: true }),
  kind('toadstool', 14, 44),
  kind('browncap', 12, 34, { share: true }),
  kind('log', 24, 80, { casts: true }),
  kind('stump', 20, 64, { casts: true }),
  kind('boulderA', 22, 90, { casts: true }),
  kind('boulderB', 22, 90, { casts: true }),
  kind('slab', 22, 90, { casts: true }),
  kind('pebbles', 12, 34, { share: true }),
  kind('saguaro', 26, 90, { casts: true }),
  kind('barrel', 16, 60, { casts: true }),
  kind('pricklypear', 18, 70, { casts: true }),
  kind('dryshrub', 16, 60, { share: true }),
  kind('bones', 22, 80, { casts: true }),
  kind('driftwood', 20, 70, { casts: true }),
  kind('shells', 9, 24, { share: true }),
  kind('reeds', 18, 70),
  kind('lilypads', 18, 60),
]);
export const COVER_KIND = Object.freeze(Object.fromEntries(COVER_KINDS.map((k, i) => [k.name, i])));

/** Floats a placed thing: x, y, z, scale; yaw, lean x, lean z (the axis it stands along), seed; tint r, g, b (linear), cap. */
export const PROP_STRIDE = 12;
