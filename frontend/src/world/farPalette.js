// farPalette.js: what each biome's land looks like from afar, as data. The ground colours are the sunlit albedo a slope
// of that biome averages to (grass tips, not soil), the tree table is what a forest's crowns average to. The far land
// (world/farLevels.js) blends these by climate, so a border is a gradient tens of metres wide, never a line.
import { BIOME_NAMES, pickBiome } from './biomeTable.js';
import { TREE_KIND } from './treeKinds.js';

/** sRGB ground colour; `arid` 0 grey rock to 1 sandstone and rust; `trees` the share of the generator's rolls (one
 *  column in fifty) that grow one; `kind` which. */
export const FAR_BIOME = Object.freeze({
  snow: { ground: '#EEF3FA', arid: 0, trees: 1, kind: TREE_KIND.snowpine },
  taiga: { ground: '#86A35F', arid: 0, trees: 1, kind: TREE_KIND.pine },
  plains: { ground: '#9CBC58', arid: 0.1, trees: 0.5, kind: TREE_KIND.oak },
  forest: { ground: '#83AA4C', arid: 0, trees: 1, kind: TREE_KIND.oak },
  meadow: { ground: '#A6C45C', arid: 0.1, trees: 0.5, kind: TREE_KIND.oak },
  swamp: { ground: '#7F8C52', arid: 0.1, trees: 1, kind: TREE_KIND.willow },
  jungle: { ground: '#74AE4A', arid: 0.15, trees: 1, kind: TREE_KIND.jungle },
  savanna: { ground: '#CDBA66', arid: 0.6, trees: 0.5, kind: TREE_KIND.acacia },
  desert: { ground: '#E5CF98', arid: 0.8, trees: 0, kind: -1 },
  mesa: { ground: '#D09A66', arid: 1, trees: 0, kind: -1 },
});

/** Per kind (world/treeKinds.js): the crown's colour from afar (sRGB) and its radius, metres. */
export const FAR_TREE = Object.freeze({
  oak: { crown: '#7FA63E', radius: 2.6 },
  pine: { crown: '#4F7F4A', radius: 1.9 },
  snowpine: { crown: '#A9C0C4', radius: 1.9 },
  acacia: { crown: '#A3A648', radius: 3.0 },
  jungle: { crown: '#5E9C3C', radius: 3.4 },
  willow: { crown: '#7C8F48', radius: 2.8 },
  bush: { crown: '#7FA63E', radius: 1.0 },
});
/** The generator roots a tree on this share of columns, before a biome's own thinning (terrain.worker.js). */
export const TREE_ROLL = 0.02;

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const hexLinear = (hex) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));

/** The climate square the table spans on both axes, and its texels a side. */
const LO = -0.1, HI = 1.1, S = 96;
/** Channels per entry: linear rgb, snow, arid, trees (crowns' share of the ground), conifer (how much of them is). */
export const CLIMATE_CHANNELS = 7;
/** How far, in climate units, a border is softened to each side. */
const SOFT = 0.032;

const CONIFERS = new Set([TREE_KIND.pine, TREE_KIND.snowpine]);
const CROWN_RADII = Object.values(FAR_TREE).map((t) => t.radius);

/**
 * The biomes as a smooth function of climate: pickBiome over the (temperature, moisture) square, once for the coast and
 * once inland, each blurred by SOFT. `sample(t, m, continent, out)` fills CLIMATE_CHANNELS numbers.
 */
export function climateTable() {
  const rows = BIOME_NAMES.map((name) => {
    const b = FAR_BIOME[name];
    const r = b.kind >= 0 ? CROWN_RADII[b.kind] : 0;
    return [...hexLinear(b.ground), name === 'snow' ? 1 : 0, b.arid, Math.min(1, b.trees * TREE_ROLL * Math.PI * r * r), CONIFERS.has(b.kind) ? 1 : 0];
  });
  const table = [new Float32Array(S * S * CLIMATE_CHANNELS), new Float32Array(S * S * CLIMATE_CHANNELS)];
  const reach = Math.max(1, Math.round((SOFT / (HI - LO)) * (S - 1)));
  for (let coast = 0; coast < 2; coast++) {
    let a = table[coast];
    for (let m = 0; m < S; m++) {
      for (let t = 0; t < S; t++) {
        const at = (k) => LO + ((HI - LO) * k) / (S - 1);
        const row = rows[BIOME_NAMES.indexOf(pickBiome(at(t), at(m), coast ? -1 : 1).name)];
        for (let c = 0; c < CLIMATE_CHANNELS; c++) a[(m * S + t) * CLIMATE_CHANNELS + c] = row[c];
      }
    }
    for (const axis of [1, S, 1, S]) { // two box passes an axis: near enough a Gaussian
      const b = new Float32Array(a.length);
      for (let i = 0; i < S * S; i++) {
        const along = axis === 1 ? i % S : Math.floor(i / S);
        for (let d = -reach; d <= reach; d++) {
          const j = i + (Math.min(S - 1, Math.max(0, along + d)) - along) * axis;
          for (let c = 0; c < CLIMATE_CHANNELS; c++) b[i * CLIMATE_CHANNELS + c] += a[j * CLIMATE_CHANNELS + c] / (2 * reach + 1);
        }
      }
      a = b;
    }
    table[coast] = a;
  }
  const clampIndex = (v) => Math.min(S - 1.001, Math.max(0, ((v - LO) / (HI - LO)) * (S - 1)));
  return {
    sample(temperature, moisture, continent, out) {
      const u = clampIndex(temperature), v = clampIndex(moisture);
      const i = u | 0, j = v | 0, fu = u - i, fv = v - j;
      const inland = Math.min(1, Math.max(0, continent / 0.05 + 0.5));
      const o = (j * S + i) * CLIMATE_CHANNELS, right = CLIMATE_CHANNELS, down = S * CLIMATE_CHANNELS;
      const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      const [land, coast] = table;
      for (let c = 0; c < CLIMATE_CHANNELS; c++) {
        const k = o + c;
        const l = land[k] * w00 + land[k + right] * w10 + land[k + down] * w01 + land[k + down + right] * w11;
        const s = coast[k] * w00 + coast[k + right] * w10 + coast[k + down] * w01 + coast[k + down + right] * w11;
        out[c] = s + (l - s) * inland;
      }
      return out;
    },
  };
}
