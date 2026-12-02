// legendCrests.js — a bound legendary's crest on its element's beast form. It rides the creature chunk
// (creatures/creatureChunk.js publishes legendCrest on the store), since only a world with the roster loaded can bind a
// legendary, so the boot bundle carries none of it; render/BeastAvatar.jsx draws it.

// A few unlit glow boxes per form, in that legendary's own colours (game/creatureRoster.js palettes; legendCrests.test.js
// holds them to it), set on the form's head or back where the reveal sees them, in the box shape of
// render/beastAvatarParts.js FORM_PARTS with a colour each.
const crest = (legend, boxes) => ({ legend, boxes: boxes.map(([x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0]) => ({ pos: [x, y, z], size: [w, h, d], rot: [rx, ry, rz], color })) });
const halo = (n, r, y, colors) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return [Math.cos(a) * r, y, 0.04 + Math.sin(a) * r, 0.09, 0.09, 0.09, colors[i % colors.length], 0, a, 0.6];
});
const LEGEND_CRESTS = {
  // Ashwhale: ember spines down the neck and a cinder between the horns.
  fire: crest('ashwhale', [
    [0, 1.42, 0.02, 0.06, 0.24, 0.14, '#ff7a30', -0.5], [0, 1.78, 0.28, 0.06, 0.26, 0.14, '#ff7a30', -0.6],
    [0, 2.1, 0.5, 0.06, 0.22, 0.12, '#ffd27a', -0.6], [0, 2.5, 0.76, 0.1, 0.1, 0.1, '#ffd27a', 0.6, 0.6],
  ]),
  // Aurorel: aurora tines rising off the horns, and a violet star on the brow.
  ice: crest('aurorel', [
    [-0.5, 1.44, 0.95, 0.05, 0.3, 0.05, '#8ef0ff', 0, 0, 0.3], [0.5, 1.44, 0.95, 0.05, 0.3, 0.05, '#8ef0ff', 0, 0, -0.3],
    [-0.42, 1.48, 1.08, 0.04, 0.22, 0.04, '#7cf2c4', 0.3], [0.42, 1.48, 1.08, 0.04, 0.22, 0.04, '#7cf2c4', 0.3],
    [0, 1.02, 1.17, 0.14, 0.14, 0.04, '#b893ff', 0, 0, 0.785],
  ]),
  // Thunderstilt: a storm plume swept back off the head, and a bolt on the breast.
  lightning: crest('thunderstilt', [
    [0, 1.66, 0.1, 0.04, 0.2, 0.18, '#fff7cf', -0.4], [0, 1.7, -0.04, 0.03, 0.22, 0.14, '#ffe066', -0.7],
    [0, 1.1, 0.2, 0.05, 0.24, 0.03, '#ffe066', 0, 0, 0.5],
  ]),
  // Orrery: a ring of star-motes turning above the head.
  arcane: crest('orrery', halo(6, 0.42, 2.06, ['#fff2c8', '#8fd0ff', '#c58bff'])),
};

/** The legendary whose crest each form wears, by element. */
export const CREST_LEGEND = Object.freeze(Object.fromEntries(Object.entries(LEGEND_CRESTS).map(([el, c]) => [el, c.legend])));

/** The crest boxes `element`'s form wears when `bound` (the Field Guide's bound ids) holds its legendary, else null. */
export function legendCrest(element, bound) {
  const c = LEGEND_CRESTS[element];
  return c && Array.isArray(bound) && bound.includes(c.legend) ? c.boxes : null;
}
