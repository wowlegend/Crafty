// Rivers of flowers. Across the open country long bands of one kind of flower wind over the hills, two colours side by side, each land with
// its own: violet and white on the plains, crimson over a meadow, bluebells under the trees. A band is some fifty metres wide and
// hundreds long, so a hill two valleys off has a stripe of colour on it, and somebody who walks there stands in it to the waist.
// The grass grows them (render/sward), the ground under it takes their colour, and so does the far land (world/farLevels.ts).
import { BIOME_NAMES, type BiomeName, type Rgb } from './biomeTable.ts';
import { biomeShares } from './coverBiomes.ts';
import { smoothstep } from '../utils/maths.ts';
import { climateAt } from './heightAt.ts';
import { hexLinear } from './farPalette.ts';
import { lawAt, type Law } from './law.ts';
import type { Noise } from './worldNoise.ts';

/** The two colours of a land's band, one to each side, and how thick they stand. Sand and bare rock have none: with no grass to stand in, a band there was spilled paint. Each has more blue in it than green, by which the land knows them (world/farSward.ts). */
const KINDS: Readonly<Partial<Record<BiomeName, readonly [string, string, number]>>> = {
  plains: ['#A47CF4', '#FF8FCF', 1], meadow: ['#F0364F', '#FF93BC', 1], forest: ['#8C9BFF', '#E6BEFF', 0.9], taiga: ['#E056A8', '#FAD2EC', 0.9],
  swamp: ['#A866CC', '#E2CCF2', 0.6], jungle: ['#FF3F7E', '#FF90C6', 0.7], savanna: ['#D4465C', '#F6CFE0', 0.7],
};
/** Under the great bloom (law.ts) none is so deep that a whole hill of it would be a wound. */
const PALE: typeof KINDS = {
  plains: ['#A98BFA', '#FFB3DA', 1], meadow: ['#FF7FAE', '#FFE3EE', 1], forest: ['#93A4FF', '#EBCBFF', 1], taiga: ['#E88AC4', '#FFE4F3', 1],
  swamp: ['#B98ADB', '#E9D6F8', 0.8], jungle: ['#FF77A4', '#FFC2DC', 0.9], savanna: ['#F28FA2', '#FFE0EA', 0.9],
};
/** Each of the other lands has two colours of its own, and only a little of what blooms in that country at home is left in them: one knows by its flowers where one is.
 *  Under the ash (law.ts) they are home's, to be seen when the colour comes back. */
const LAND: Readonly<Partial<Record<Law, readonly [string, string]>>> = {
  winter: ['#7FA8FF', '#DCE6FF'], moon: ['#C2D0FF', '#7C93FF'], ember: ['#FF3A48', '#FF8A90'], flood: ['#4F63FF', '#C9D2FF'], mirror: ['#FFC6E4', '#CBD6FF'],
  night: ['#4FB4FF', '#C77DFF'], wind: ['#E8203A', '#FF7F92'], caps: ['#4F9CFF', '#FF86DC'], deep: ['#FF3866', '#FFA9C0'], above: ['#E8409A', '#FFE2F4'],
};
type Row = { a: Rgb; b: Rgb; thick: number } | null;
const mixed = (own: Rgb, land: Rgb): Rgb => [0, 1, 2].map((k) => own[k] * 0.18 + land[k] * 0.82) as Rgb;
const rowsOf = (kinds: typeof KINDS, land?: readonly [string, string]): Row[] => BIOME_NAMES.map((n) => {
  const k = kinds[n]; if (!k) return null;
  const a = hexLinear(k[0]), b = hexLinear(k[1]);
  return land ? { a: mixed(a, hexLinear(land[0])), b: mixed(b, hexLinear(land[1])), thick: k[2] } : { a, b, thick: k[2] };
});
const ROWS = rowsOf(KINDS), LAND_ROWS: Partial<Record<Law, Row[]>> = { bloom: rowsOf(PALE) };
for (const law of Object.keys(LAND) as Law[]) LAND_ROWS[law] = rowsOf(KINDS, LAND[law]);

/** `share` of the blades that are flowers, 0 to 1, and their colour, linear: it is there a little way past the band's edge too, so nothing blends into black. */
export interface Bloom { share: number; rgb: Rgb }
export const newBloom = (): Bloom => ({ share: 0, rgb: [0, 0, 0] });

/** Half a band's width where it is widest, in the noise's own units, and the softness of its edge. */
const WIDE = 0.16, EDGE = 0.06;
/** Two there are in every world, round the village: one crosses the meadow that the fire looks out on, and one the slope that a newcomer climbs. Each runs east
 *  along `z` from `x` as far as `reach` to both sides, `half` its width, metres. */
const HOME = [{ x: 0, z: -66, reach: 125, half: 17 }, { x: 34, z: 21, reach: 32, half: 6.5 }];

/** What blooms at world (x, z), whose land is so much of each biome (`shares`, in BIOME_NAMES order). */
export function bloomAt(noise2D: Noise, shares: ArrayLike<number>, x: number, z: number, out: Bloom): Bloom {
  // The line where a slow noise is nought winds on without an end, and never meets itself: that is the band's middle.
  let v = noise2D(x / 420 + 7.3, z / 420 - 2.1) + 0.16 * noise2D(x / 61 - 40, z / 61 + 13);
  const law = lawAt(noise2D), more = law === 'bloom', rows = LAND_ROWS[law] ?? ROWS; if (more) v *= 0.42; // under the great bloom (law.ts) the rivers are lakes
  let swell = -1;
  for (const { x: at, z: line, reach, half } of HOME) {
    if (Math.abs(x - at) > reach) continue;
    const off = ((z - line - 0.75 * half * Math.sin(x / (half * 1.9)) - 0.35 * half * Math.sin(x / (half * 0.75) + 1)) / half) * WIDE;
    if (Math.abs(off) < Math.abs(v)) { v = off; swell = 1 - smoothstep(reach * 0.6, reach, Math.abs(x - at)); }
  }
  out.share = 0; out.rgb[0] = out.rgb[1] = out.rgb[2] = 0;
  if (Math.abs(v) > WIDE + EDGE + 0.05) return out;
  // It swells and thins on its way, and breaks off for a while.
  if (swell < 0) swell = more ? smoothstep(-0.9, -0.3, noise2D(x / 210 - 71, z / 210 + 19)) : smoothstep(-0.35, 0.5, noise2D(x / 210 - 71, z / 210 + 19));
  const inside = 1 - smoothstep(WIDE * swell, WIDE * swell + EDGE, Math.abs(v)), side = smoothstep(-0.03, 0.03, v + 0.02 * noise2D(x / 9, z / 9));
  let all = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], w = shares[i];
    if (!row || w <= 0) continue;
    all += w; out.share += w * row.thick;
    for (let k = 0; k < 3; k++) out.rgb[k] += w * (row.a[k] + (row.b[k] - row.a[k]) * side);
  }
  if (all > 0) for (let k = 0; k < 3; k++) out.rgb[k] /= all;
  out.share *= inside * smoothstep(0, 0.35, swell);
  return out;
}

const _shares = new Float32Array(BIOME_NAMES.length);
/** The same, of a place whose climate nobody has looked up yet. */
export function bloomOver(noise2D: Noise, x: number, z: number, out: Bloom): Bloom {
  const { temperature, moisture } = climateAt(noise2D, x, z);
  return bloomAt(noise2D, biomeShares(temperature, moisture, noise2D(x * 0.0011, z * 0.0011), _shares), x, z, out);
}
