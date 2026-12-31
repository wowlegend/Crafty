// What stands out of a cliff and hangs down it (render/cliffModels.ts), a column at a time: crags with turf on their steps, ivy, cushions of rock cress,
// ferns in the cracks and a crooked pine here and there. World hashes and the world's own noise alone, so a chunk grows the same whatever order it
// loads in. Pure; world/coverProps.ts calls it for each column whose ground is too steep for the meadow.
import { hash01 } from '../game/grassVariation.ts';
import { BIOME_ID } from './biomeTable.ts';
import { COVER_KIND as K } from './coverKinds.ts';
import { CRAG_SINK } from './crag.ts';
import { mix, smoothstep } from '../utils/maths.ts';
import type { Noise } from './worldNoise.ts';

/** The least steep a cliff is: its normal's y. */
export const CLIFF_NY = 0.76;

type Tint = readonly number[];
interface Spot { wx: number; wz: number; /** The ground's normal there. */ nx: number; ny: number; nz: number; noise2D: Noise; /** Its biomes, from this column's first. */ shares: Float32Array; from: number; /** Its stone's colour. */ stone: Tint;
  /** How far the ground falls over some metres down the slope (of a negative number, rises up it). */ fall(metres: number): number;
  put(kind: number, at: { u: number; v: number; scale: number; yaw: number; lean: number; sink: number; tint: Tint; cap: number }): void }

const linear = (h: number) => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const CRESS = [0x9a6bee, 0xee7fc2, 0xffffff, 0x9a8ff5, 0xffdc5a].map(linear), GREENS = [0xffffff, 0xe9f7c4, 0xd6efcf].map(linear), DRY = [0xffffff, 0xf2dfc0].map(linear);

/** What the grey rock of a cliff is to a stone that lies in the meadow: darker, and blue in it. */
const COOL = [0.6, 0.66, 0.82];

/** The one column of each `cell` metres square that may bear a thing of which there are few, never two side by side. */
const chosen = (wx: number, wz: number, cell: number, salt: number) => {
  const cx = Math.floor(wx / cell), cz = Math.floor(wz / cell);
  return wx === cx * cell + Math.floor(hash01(cx, cz, salt) * cell) && wz === cz * cell + Math.floor(hash01(cx, cz, salt + 1) * cell) ? hash01(cx, cz, salt + 2) : 1;
};

export function cliffSide({ wx, wz, nx, ny, nz, noise2D, shares, from, stone, fall, put }: Spot) {
  const share = (name: keyof typeof BIOME_ID) => shares[from + BIOME_ID[name]]!;
  const down = Math.atan2(nx, nz), roll = (salt: number) => hash01(wx, wz, salt);
  const arid = share('desert') + share('mesa') + share('savanna') * 0.5, white = share('snow'), green = Math.max(0, 1 - arid - white);
  const steep = smoothstep(CLIFF_NY, CLIFF_NY - 0.08, ny), spot = (salt: number) => ({ u: roll(salt), v: roll(salt + 1) });
  // A crag needs a cliff of its own height round it, or it stands on a bank like a parcel.
  const high = fall(1.8) > 1.1 && fall(-1.5) < -0.9;
  if (high && chosen(wx, wz, 6, 910) < 0.6 * (1 - 0.9 * Math.min(1, arid))) {
    const scale = mix(0.75, 1.9, roll(913) ** 2);
    put(K.crag, { ...spot(914), scale, yaw: down + (roll(916) - 0.5) * 0.7, lean: 0, sink: CRAG_SINK * scale, tint: stone.map((c, k) => c * mix(COOL[k]!, 1, Math.min(1, arid))), cap: 1 });
  }
  if (high && chosen(wx, wz, 11, 920) < 0.62 * (green + white * 0.7 + share('savanna') * 0.4)) {
    put(K.rockpine, { ...spot(923), scale: mix(0.8, 1.45, roll(925)), yaw: down + (roll(926) - 0.5) * 0.8, lean: 0, sink: 0.05, tint: GREENS[Math.floor(roll(927) * 3)]!, cap: 0 });
  }
  const hangs = smoothstep(0.02, 0.4, noise2D(wx / 17 + 31.7, wz / 17 - 12.3));
  if (roll(930) < 0.15 * steep * hangs * green) put(K.ivy, { ...spot(931), scale: mix(0.75, 1.35, roll(933)), yaw: down + (roll(934) - 0.5) * 0.3, lean: 1, sink: 0, tint: GREENS[Math.floor(roll(935) * 3)]!, cap: 0 });
  // The cress of one stretch of rock is of one colour, with some of its neighbour's.
  const spills = smoothstep(0.05, 0.42, noise2D(wx / 13 - 7.9, wz / 13 + 23.1)) * (green + white * 0.25);
  if (roll(940) < 0.34 * steep * spills) {
    const hue = (noise2D(wx / 41 + 3.3, wz / 41 + 8.8) * 0.5 + 0.5) * 5 + (roll(945) - 0.5) * 1.3;
    put(K.cushion, { ...spot(941), scale: mix(0.7, 1.5, roll(943)), yaw: down + (roll(944) - 0.5) * 0.5, lean: 1, sink: 0.02, tint: CRESS[Math.min(4, Math.max(0, Math.floor(hue)))]!, cap: 0 });
  }
  const damp = share('forest') + share('jungle') * 1.4 + share('taiga') * 0.8 + share('swamp') + share('meadow') * 0.4;
  if (roll(950) < 0.16 * steep * damp) put(K.fern, { ...spot(951), scale: mix(0.5, 0.9, roll(953)), yaw: roll(954) * 6.283, lean: 0.25, sink: 0.02, tint: GREENS[Math.floor(roll(955) * 3)]!, cap: 0 });
  if (roll(960) < 0.05 * steep * arid) put(K.dryshrub, { ...spot(961), scale: mix(0.7, 1.3, roll(963)), yaw: roll(964) * 6.283, lean: 0.6, sink: 0.02, tint: DRY[Math.floor(roll(965) * 2)]!, cap: 0 });
}
