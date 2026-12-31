// shoals.ts: where fish swim in company (render/Shoals.tsx draws them): one shoal at most to a square of sea, always the same one, round a
// middle that keeps clear of the bed, the shore and the waves. Pure.
import { hash01 } from '../game/grassVariation.ts';
import type { BiomeName } from './biomeTable.ts';
import { SEA_LEVEL } from './oceanProfile.ts';

/** How a kind of fish looks and keeps company: metres long, how tall for that, how many, how far apart they keep, metres a second. */
export interface ShoalKind { long: number; tall: number; many: number; apart: number; speed: number; back: string; side: string; bars: string; barred: number }
const KINDS = {
  tang: { long: 0.56, tall: 1.55, many: 49, apart: 3.0, speed: 0.8, back: '#1838C8', side: '#2E7BFF', bars: '#FFD41E', barred: 0.35 },
  butterfly: { long: 0.53, tall: 1.8, many: 30, apart: 3.1, speed: 0.55, back: '#F0A800', side: '#FFE23C', bars: '#1A1A22', barred: 0.9 },
  anthias: { long: 0.4, tall: 1.05, many: 91, apart: 3.4, speed: 0.75, back: '#FF4A2E', side: '#FF9A4A', bars: '#FF5FB8', barred: 0.4 },
  sergeant: { long: 0.46, tall: 1.4, many: 57, apart: 2.7, speed: 0.7, back: '#3E8FA0', side: '#EAF6F4', bars: '#15202C', barred: 1 },
  silverside: { long: 0.37, tall: 0.75, many: 91, apart: 3.0, speed: 1.25, back: '#2F6E86', side: '#E6F4FA', bars: '#9CC4D4', barred: 0.2 },
  mackerel: { long: 0.78, tall: 0.8, many: 60, apart: 4.1, speed: 1.5, back: '#1F6A5A', side: '#DCEDE8', bars: '#12332E', barred: 0.7 },
  perch: { long: 0.65, tall: 1.2, many: 26, apart: 3.5, speed: 0.6, back: '#5A6A2A', side: '#C9C46A', bars: '#2E3A18', barred: 0.85 },
} satisfies Record<string, ShoalKind>;
const WARM = [KINDS.tang, KINDS.butterfly, KINDS.anthias, KINDS.sergeant, KINDS.silverside, KINDS.anthias], COOL = [KINDS.silverside, KINDS.mackerel, KINDS.perch, KINDS.silverside];
const HOT: ReadonlySet<BiomeName> = new Set<BiomeName>(['jungle', 'savanna', 'desert', 'mesa', 'meadow']);
/** The most fish one shoal has. */
export const SHOAL_MOST = 91;
/** The big ones, which go alone or a few together, on long rounds: a manta by its span, a turtle by its length. */
const BIG = {
  manta: { long: 3.6, tall: 1, many: 2, apart: 5, speed: 1.7, back: '#16263A', side: '#EEF4F6', bars: '#C9D6DE', barred: 0.9 },
  turtle: { long: 1.7, tall: 1, many: 1, apart: 0, speed: 0.9, back: '#A39A48', side: '#EFE0B0', bars: '#2E3818', barred: 0.95 },
} satisfies Record<string, ShoalKind>;
export type BigName = keyof typeof BIG;
/** Jellyfish, by the width of a bell: they hang in deep water, far apart, and are lamps there by night. */
const bell = (back: string, side: string, bars: string): ShoalKind => ({ long: 0.85, tall: 1, many: 14, apart: 6, speed: 0.22, back, side, bars, barred: 0.7 });
const JELLIES = [bell('#FF8AC8', '#FF3FA0', '#FFE0F2'), bell('#6FC8FF', '#2F7BFF', '#E2F6FF'), bell('#C79BFF', '#8A3FFF', '#F3E6FF'), bell('#7CF5D8', '#18C9A8', '#E6FFF6')];

/** `wide` how far its round goes from its middle, `rise` how far up and down, `turn` where in it they are. */
export interface Shoal { x: number; y: number; z: number; wide: number; rise: number; turn: number; kind: ShoalKind }
export const SQUARE_M = 26;
/** `stack`: a great rock in the sea, which is no shore. `top`: how high they swim over it, where that is not the sea's own face: under the law of the sea overhead (law.ts) they go
 *  over hills and through the woods. */
export interface Bed { groundY: number; isWater: boolean; biome: BiomeName; stack?: boolean; top?: number }

export type Asks = [bed: (x: number, z: number) => Bed, now: (x: number, z: number) => number | null | undefined];
/** As high as they swim, and as low over the bed. */
const TOP = SEA_LEVEL - 0.7, CLEAR_M = 0.7;
/** How low they may swim within `r` metres of (x, z): never, where there is land in it or something is built, for a hall on the bed of the sea is dry inside. */
function floorOf(x: number, z: number, r: number, ...[bed, now]: Asks) {
  let floor = 0;
  for (let k = 0; k < 13; k++) {
    const a = (k / 8) * Math.PI * 2, d = k === 12 ? 0 : k < 8 ? r : r / 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, { groundY, isWater } = bed(px, pz), stands = now(px, pz);
    if (!isWater || (stands != null && stands > groundY + 1.6)) return Infinity;
    floor = Math.max(floor, groundY);
  }
  return floor + CLEAR_M;
}

/** The shoal of square (i, j), or null: `bed` is the land's own shape there, `now` what stands on it today, or null where that isn't known. */
export function shoalIn(i: number, j: number, ...[bed, now]: Asks): Shoal | null {
  const roll = (salt: number) => hash01(i, j, 5200 + salt);
  if (roll(0) > 0.62) return null;
  const x = (i + 0.3 + 0.4 * roll(1)) * SQUARE_M, z = (j + 0.3 + 0.4 * roll(2)) * SQUARE_M, wide = 3.5 + 3.5 * roll(3), middle = bed(x, z);
  if (!middle.isWater || middle.biome === 'swamp') return null;
  const floor = floorOf(x, z, wide + 1.5, bed, now), room = (middle.top ?? TOP) - floor;
  if (room < 0.9) return null;
  const kinds = HOT.has(middle.biome) ? WARM : COOL, rise = Math.min(1.1, room * 0.22), up = Math.min(room - rise, 0.8 + rise + (middle.top ? 9 : 3) * roll(4));
  return { x, y: floor + Math.max(rise, up), z, wide, rise, turn: roll(5) * 100, kind: kinds[Math.floor(roll(6) * kinds.length)]! };
}

export const BIG_SQUARE_M = 58;
/** The big one of square (i, j): a turtle over a shelf, mantas where it is deeper, both in warm water. */
export function bigIn(i: number, j: number, ...[bed, now]: Asks): (Shoal & { name: BigName }) | null {
  const roll = (salt: number) => hash01(i, j, 5300 + salt);
  if (roll(0) > 0.7) return null;
  const x = (i + 0.35 + 0.3 * roll(1)) * BIG_SQUARE_M, z = (j + 0.35 + 0.3 * roll(2)) * BIG_SQUARE_M, wide = 6 + 7 * roll(3), middle = bed(x, z);
  if (!middle.isWater || !HOT.has(middle.biome)) return null;
  const floor = floorOf(x, z, wide + 2, bed, now), room = (middle.top ?? TOP) - 0.5 - floor;
  if (room < 1.6) return null;
  const name: BigName = room > 4.5 && roll(4) < 0.75 ? 'manta' : 'turtle', rise = Math.min(1.8, room * 0.25);
  return { name, x, y: floor + rise + (room - 2 * rise) * (0.25 + 0.5 * roll(5)), z, wide, rise, turn: roll(6) * 100, kind: BIG[name] };
}

export const JELLY_SQUARE_M = 44;
/** The jellyfish of square (i, j): in any deep water but a swamp's. */
export function jellyIn(i: number, j: number, ...[bed, now]: Asks): Shoal | null {
  const roll = (salt: number) => hash01(i, j, 5400 + salt);
  if (roll(0) > 0.55) return null;
  const x = (i + 0.3 + 0.4 * roll(1)) * JELLY_SQUARE_M, z = (j + 0.3 + 0.4 * roll(2)) * JELLY_SQUARE_M, wide = 5 + 3 * roll(3), middle = bed(x, z);
  if (!middle.isWater || middle.biome === 'swamp') return null;
  // What hangs from them is twice as long as they are wide.
  const floor = floorOf(x, z, wide + 4, bed, now) + 1.6, room = (middle.top ?? TOP) - 0.6 - floor;
  if (room < 2.4) return null;
  const rise = room * 0.42;
  return { x, y: floor + room / 2, z, wide, rise, turn: roll(4) * 100, kind: JELLIES[Math.floor(roll(5) * JELLIES.length)]! };
}
