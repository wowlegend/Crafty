// Where trees stand and which. A wood is not scattered evenly: it thickens to a closed heart, opens in clearings, and
// thins at its edge into young trees; a birch grove or a stand of maples keeps to its own; plains hold lone trees and
// the odd copse. All of it is read from the world's seeded noise and its column hash, so a seed grows one forest, in
// any chunk order.
// PURE: the caller passes the world's `noise2D`, its `hash(x, z, salt)` (world/worldNoise.ts) and the climate.
import { computeHeight } from './heightAt.ts';
import { capOf } from './caps.ts';
import { columnSurface, aboveTreeLine } from './columnSurface.ts';
import { lawAt, sunkBy, WADES_M } from './law.ts';
import { BEACH_BAND_TOP, SEA_LEVEL } from './oceanProfile.ts';
import { hearthDistance } from './homeAnchor.ts';
import { isTitan } from './treeCut.ts';
import { treelessAt } from './treeless.ts';
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';
import { onStack } from './seaStacks.ts';
import type { Flora } from './biomeTable.ts';
import type { PlantedKind } from './treeKinds.ts';
import type { ColumnHash, Noise } from './worldNoise.ts';
import type { Flat } from '../types/place.ts';


const GRASS = 1, DIRT = 2, SAND = 4, SNOW = 5;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** No flora grows denser: the cheap first cut of the column hash. */
export const DENSEST = 0.075;
/** Trees keep this far apart, metres, trunk to trunk. */
const ROOM: Readonly<{ great: number } & Partial<Record<TreeKind, number>>> = { great: 18, jungle: 4, acacia: 7, willow: 5, bigcap: 7 };
export const ROOM_MOST = 3;
/** Rise over the four metres round a trunk that nothing grows on. */
const STEEP = 3.4;
/** The same on a rock in the sea: there one clings to a ledge. */
const CLINGS = 8;

/** The heart of a wood: what stands on a rock in the sea (seaStacks.ts), where no axe has been. */
const HEART = 0.7;
/** How wooded the land is here, about -1 to 1: broad woods, their hearts and clearings. */
export function woodland(noise2D: Noise, x: number, z: number) {
  return noise2D(x * 0.013 + 311.7, z * 0.013 - 94.2) * 0.7 + noise2D(x * 0.045 - 41.3, z * 0.045 + 77.9) * 0.42;
}

// By flora (world/biomeTable.ts): how likely a column is to root a tree at woodland `w`, and which tree from roll `r`
// with `g` the slow noise that keeps a grove to one kind.
/** Up to where a roll means a tree, and which, in pairs. */
type Odds = [number, TreeKind, number?, TreeKind?, number?, TreeKind?, number?, TreeKind?, number?, TreeKind?];
const pick = (r: number, ...table: Odds) => { for (let i = 0; i < table.length; i += 2) if (r < (table[i] as number)) return table[i + 1] as TreeKind; return table.at(-1) as TreeKind; };
const edge = (w: number, lo: number, hi: number) => w > lo && w < hi;
interface Wood { density(w: number): number; kind(r: number, w: number, g: number): TreeKind }
const WOODS: Readonly<Partial<Record<Flora, Wood>> & Record<'swamp' | 'snow' | 'shore', Wood>> = {
  forest: {
    density: (w) => 0.003 + 0.07 * smooth(-0.34, 0.12, w),
    kind: (r, w, g) => {
      if (edge(w, -0.36, -0.06) && r < 0.6) return 'sapling';
      if (g > 0.3) return pick(r, 0.82, 'birch', 0.9, 'sapling', 0.95, 'oak', 1, 'snag');
      if (g < -0.42) return pick(r, 0.68, 'maple', 0.86, 'oak', 1, 'sapling');
      return pick(r, 0.68, 'oak', 0.8, 'birch', 0.86, 'maple', 0.975, 'sapling', 1, 'snag');
    },
  },
  plains_tree: {
    density: (w) => 0.0022 + 0.04 * smooth(0.36, 0.66, w),
    kind: (r, w, g) => (edge(w, 0.36, 0.5) && r < 0.5 ? 'sapling' : g > 0.35 ? pick(r, 0.75, 'birch', 1, 'oak') : g < -0.4 ? pick(r, 0.7, 'maple', 1, 'oak') : pick(r, 0.72, 'oak', 0.82, 'maple', 0.93, 'birch', 1, 'sapling')),
  },
  flowers: {
    density: (w) => 0.002 + 0.03 * smooth(0.3, 0.62, w),
    kind: (r, w, g) => (g > 0 ? pick(r, 0.7, 'birch', 0.85, 'sapling', 1, 'oak') : pick(r, 0.5, 'maple', 0.7, 'sapling', 0.85, 'birch', 1, 'oak')),
  },
  pine: {
    density: (w) => 0.005 + 0.062 * smooth(-0.4, 0.15, w),
    kind: (r, w, g) => pick(r, 0.84, 'pine', g > 0.25 ? 0.95 : 0.88, 'birch', 0.96, 'sapling', 1, 'snag'),
  },
  jungle: {
    density: (w) => 0.012 + 0.063 * smooth(-0.5, 0, w),
    kind: (r, w) => (edge(w, -0.5, -0.2) && r < 0.4 ? 'palm' : pick(r, 0.56, 'jungle', 0.72, 'palm', 0.86, 'oak', 1, 'sapling')),
  },
  savanna: { density: (w) => 0.003 + 0.009 * smooth(-0.1, 0.5, w), kind: (r) => pick(r, 0.9, 'acacia', 0.97, 'sapling', 1, 'snag') },
  swamp: { density: (w) => 0.008 + 0.028 * smooth(-0.4, 0.3, w), kind: (r) => pick(r, 0.34, 'willow', 0.42, 'snag', 0.74, 'bigcap', 1, 'stool') },
  snow: { density: (w) => 0.003 + 0.045 * smooth(-0.25, 0.35, w), kind: (r) => pick(r, 0.965, 'snowpine', 1, 'snag') },
  shore: { density: (w) => 0.003 + 0.022 * smooth(-0.1, 0.4, w), kind: () => 'palm' },
};
const WARM: ReadonlySet<Flora> = new Set<Flora>(['jungle', 'savanna', 'cactus', 'plains_tree', 'flowers']);

/** Which wood a column belongs to, from the block on its top, its flora and its height, or null for bare ground. */
function woodOf(block: number, flora: Flora, surfaceY: number): Wood | null {
  if (block === GRASS) return WOODS[flora] ?? null;
  if (block === SNOW) return WOODS.snow;
  if (block === DIRT && flora === 'swamp') return WOODS.swamp;
  // Palms lean over a warm beach, just above the tide.
  if (block === SAND && surfaceY > SEA_LEVEL && surfaceY < BEACH_BAND_TOP + 2 && WARM.has(flora)) return WOODS.shore;
  return null;
}

/** The chance that a column roots a tree, before neighbours thin it: for a reader that wants a wood's density and not
 *  its trees (world/farLevels.js). `block` is the column's top block, `flora` its biome's. */
export function woodDensity(noise2D: Noise, block: number, flora: Flora, surfaceY: number, x: number, z: number, continent = 0) {
  const wood = woodOf(block, flora, surfaceY);
  return !wood ? 0 : onStack(continent) ? DENSEST : wood.density(woodland(noise2D, x, z));
}

/** How far the ground climbs over the four metres round (x, z). */
export function groundRise(noise2D: Noise, x: number, z: number) {
  const h = (dx: number, dz: number) => computeHeight(noise2D, x + dx, z + dz).baseHeight;
  return Math.max(Math.abs(h(2, 0) - h(-2, 0)), Math.abs(h(0, 2) - h(0, -2)));
}

// THE GREAT TREES: one in some of the world's 288 m squares, thirty metres high, seen across a valley. The worker roots
// one in its chunk; the view draws every one near enough to see, loaded or not (render/trees/forest.js).
export const GREAT_CELL = 288;
const GREAT_SHARE = 0.6;
const GREAT_FLORA: ReadonlySet<Flora> = new Set<Flora>(['forest', 'plains_tree', 'flowers', 'jungle']);

/** The chunk-centred column of a point if a great tree can stand on it: open, level, grown-over ground. */
function greatSite(noise2D: Noise, wx: number, wz: number): Flat | null {
  // Mid-chunk, so the whole trunk stands in one.
  const x = chunkOf(wx) * CHUNK_SIZE + 8, z = chunkOf(wz) * CHUNK_SIZE + 8;
  const s = columnSurface(noise2D, x, z);
  if (s.surfaceBlock !== GRASS || !GREAT_FLORA.has(s.biome.flora) || s.surfaceY > 80 || s.surfaceY < BEACH_BAND_TOP + 3) return null;
  if (groundRise(noise2D, x, z) > 1.6 || groundRise(noise2D, x + 5, z) > 2.4 || groundRise(noise2D, x, z + 5) > 2.4) return null;
  return { x, z };
}

const squares = new WeakMap<Noise, Map<number, Flat | null>>(); // of each world: the view asks for the sixty round it with every chunk that comes
/** The column of the great tree of square (gx, gz), or null where that square has none. */
export function greatTree(noise2D: Noise, hash: ColumnHash, gx: number, gz: number): Flat | null {
  let found = squares.get(noise2D);
  if (!found) squares.set(noise2D, found = new Map());
  const key = (gx + 0x8000) * 0x10000 + gz + 0x8000;
  let t = found.get(key);
  if (t === undefined) found.set(key, t = findGreat(noise2D, hash, gx, gz));
  return t;
}
function findGreat(noise2D: Noise, hash: ColumnHash, gx: number, gz: number): Flat | null {
  if (hash(gx, gz, 90) > GREAT_SHARE) return null;
  for (let i = 0; i < 6; i++) {
    const at = (g: number, salt: number) => g * GREAT_CELL + 24 + hash(gx, gz, salt + i * 2) * (GREAT_CELL - 48);
    const t = greatSite(noise2D, at(gx, 91), at(gz, 92));
    if (t && Math.hypot(t.x, t.z) > HOME_GREAT[1] + 60) return t;
  }
  return null;
}

/** How near and how far from the Hearth its own great tree stands: every world has one in sight of home. */
const HOME_GREAT = [90, 210];
const homes = new WeakMap<Noise, Flat | null>(); // one a world: every chunk asks
function homeGreatTree(noise2D: Noise, hash: ColumnHash) {
  if (!homes.has(noise2D)) {
    let t: Flat | null = null;
    for (let i = 0; i < 60 && !t; i++) {
      const a = hash(i, 7, 93) * Math.PI * 2, d = HOME_GREAT[0] + (HOME_GREAT[1] - HOME_GREAT[0]) * hash(i, 7, 94);
      t = greatSite(noise2D, Math.cos(a) * d, Math.sin(a) * d);
      if (t && hearthDistance(t.x, t.z) < 70) t = null;
    }
    homes.set(noise2D, t);
  }
  return homes.get(noise2D);
}

/** Every great tree within `reach` metres of (x, z). */
export function greatTreesNear(noise2D: Noise, hash: ColumnHash, x: number, z: number, reach: number): Flat[] {
  if (lawAt(noise2D) === 'caps') return []; // no oak under the great caps
  const near = (t: Flat | null | undefined): t is Flat => !!t && Math.hypot(t.x - x, t.z - z) <= reach;
  const home = homeGreatTree(noise2D, hash);
  const out = near(home) ? [home] : [];
  for (let gz = Math.floor((z - reach) / GREAT_CELL); gz <= Math.floor((z + reach) / GREAT_CELL); gz++) {
    for (let gx = Math.floor((x - reach) / GREAT_CELL); gx <= Math.floor((x + reach) / GREAT_CELL); gx++) {
      const t = greatTree(noise2D, hash, gx, gz);
      if (near(t)) out.push(t);
    }
  }
  return out;
}

/** Whether a titan stands at its place: on grass, and not on a cliff. */
export const titanStands = (noise2D: Noise, t: Flat, block: number) => block === GRASS && groundRise(noise2D, t.x, t.z) < STEEP;
/** THE GREAT CAPS (law.ts): in most squares of the land a mushroom as tall as a tower. Its seed is one more than a common one's (treeCut.ts TITAN). */
const TITAN_CELL = 92, TITAN_ROOM = 13;
export function titansNear(hash: ColumnHash, x: number, z: number, reach: number): Flat[] {
  const out: Flat[] = [];
  for (let gz = Math.floor((z - reach) / TITAN_CELL); gz <= Math.floor((z + reach) / TITAN_CELL); gz++) for (let gx = Math.floor((x - reach) / TITAN_CELL); gx <= Math.floor((x + reach) / TITAN_CELL); gx++) {
    if (hash(gx, gz, 95) > 0.8) continue;
    const at = (g: number, salt: number) => Math.floor((g + 0.12 + 0.76 * hash(gx, gz, salt)) * TITAN_CELL), t = { x: at(gx, 96), z: at(gz, 97) };
    if (Math.hypot(t.x - x, t.z - z) <= reach && hearthDistance(t.x, t.z) > 44) out.push(t);
  }
  return out;
}

/** What a tree is, size and shape and heading, is what its seed's last digits say (world/treeCut.ts drawOf), and a loaded tree's seed comes in
 *  32 bits: every tree has it so from the start, or it is another tree from afar. */
export const treeSeed = (hash: ColumnHash, x: number, z: number) => Math.fround(hash(x, z, 6));

/** A titan's is over 1 (world/treeCut.ts), and in 32 bits too. */
export const titanSeed = (hash: ColumnHash, x: number, z: number) => Math.fround(1 + hash(x, z, 6));

/** A tree at a world column. */
export interface PlantedTree extends Flat { kind: TreeKind; seed: number }
/** The trees of one chunk. `surfaceAt(x, z)` answers a column's top as the worker has it built, y below the sea for water; `clear` what is kept bare. */
export function plantChunk({ noise2D, hash, cx, cz, surfaceAt, clear = treelessAt }: {
  noise2D: Noise; hash: ColumnHash; cx: number; cz: number; surfaceAt(x: number, z: number): { y: number; block: number }; clear?: typeof treelessAt;
}) {
  const out: PlantedTree[] = [];
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  const giant = lawAt(noise2D) === 'caps', greats = greatTreesNear(noise2D, hash, x0 + 8, z0 + 8, 40), titans = giant ? titansNear(hash, x0 + 8, z0 + 8, 30) : [];
  for (const g of greats) if (chunkOf(g.x) === cx && chunkOf(g.z) === cz && surfaceAt(g.x, g.z).block === GRASS && !clear(noise2D, g.x, g.z)) out.push({ kind: 'great', x: g.x, z: g.z, seed: treeSeed(hash, g.x, g.z) });
  for (const t of titans) if (chunkOf(t.x) === cx && chunkOf(t.z) === cz && titanStands(noise2D, t, surfaceAt(t.x, t.z).block) && !clear(noise2D, t.x, t.z)) out.push({ kind: 'bigcap', x: t.x, z: t.z, seed: titanSeed(hash, t.x, t.z) });
  for (let z = z0; z < z0 + CHUNK_SIZE; z++) for (let x = x0; x < x0 + CHUNK_SIZE; x++) {
    const h = hash(x, z, 1);
    if (h >= DENSEST) continue;
    const { y, block } = surfaceAt(x, z);
    // A swamp's trees stand in the shallows too.
    const drowned = block === SAND && y > SEA_LEVEL - WADES_M && y <= SEA_LEVEL && sunkBy(noise2D, x, z) > 0;
    if (y <= (drowned ? 0 : block === DIRT ? SEA_LEVEL - 2 : SEA_LEVEL) || (block !== GRASS && block !== SNOW && block !== DIRT && block !== SAND)) continue;
    if (titans.some((t) => Math.hypot(t.x - x, t.z - z) < TITAN_ROOM)) continue;
    if (greats.some((g) => Math.hypot(g.x - x, g.z - z) < ROOM.great)) continue;
    const s = columnSurface(noise2D, x, z);
    if (aboveTreeLine(y, s.n)) continue; // nothing grows above the tree line (world/columnSurface.ts)
    const wood = woodOf(drowned ? s.biome.surfaceBlock as number : block, s.biome.flora, y);
    if (!wood) continue;
    const lofty = onStack(s.continent), w = lofty ? HEART : woodland(noise2D, x, z);
    if (!lofty && h >= wood.density(w)) continue;
    let kind = wood.kind(hash(x, z, 7), w, noise2D(x * 0.0085 + 77.1, z * 0.0085 + 12.4));
    if (giant) kind = hash(x, z, 13) < 0.6 ? 'bigcap' : 'stool';
    if (drowned && (kind === 'sapling' || kind === 'stool')) continue; // all of it is under the water
    if (kind === 'stool' && y <= SEA_LEVEL + 1) kind = 'bigcap'; // a low one would lie under water: there stands a tall one
    // Of two too close together, the one with the lower draw stands: each column decides alone, so chunks agree.
    const room = lofty ? 2 : ROOM[kind] ?? ROOM_MOST;
    if (crowded(hash, x, z, h, room)) continue;
    if (groundRise(noise2D, x, z) > (lofty ? CLINGS : STEEP) || clear(noise2D, x, z)) continue;
    out.push({ kind, x, z, seed: treeSeed(hash, x, z) });
  }
  return out;
}

/** Whether a neighbour within `room` drew lower than `h`, and so stands instead. */
export function crowded(hash: ColumnHash, x: number, z: number, h: number, room: number) {
  for (let dz = -room; dz <= room; dz++) for (let dx = -room; dx <= room; dx++) {
    if ((dx || dz) && dx * dx + dz * dz <= room * room && hash(x + dx, z + dz, 1) < h) return true;
  }
  return false;
}

// THE CELLS a tree is in the world's blocks: a trunk to walk into and to fell, and a knot of leaves at its head. The
// drawn crown (render/trees/growTree.js) is far wider and is passed through, as leaves are.
const TRUNK = { oak: [4, 3], birch: [6, 3], maple: [4, 2], pine: [6, 4], snowpine: [6, 4], jungle: [9, 4], acacia: [4, 2], willow: [4, 2], palm: [6, 3], snag: [4, 2], sapling: [2, 2], bigcap: [4, 1], stool: [1, 1], great: [15, 1] } as const satisfies Record<PlantedKind, readonly [least: number, span: number]>;
export type TreeKind = keyof typeof TRUNK;
const HEAD: Readonly<Record<TreeKind, readonly [reach: number, layers: number]>> = { oak: [1, 3], birch: [1, 2], maple: [2, 1], pine: [1, 3], snowpine: [1, 3], jungle: [2, 2], acacia: [2, 1], willow: [2, 2], palm: [1, 1], snag: [0, 0], sapling: [1, 1], bigcap: [0, 0], stool: [0, 0], great: [0, 0] };

type Offset = [dx: number, dy: number, dz: number];
/** The cells of a tree of `kind`, offsets from the cell its trunk stands on. A titan's stem is as thick as a great tree's, up to under its cap. */
export function treeCells(kind: TreeKind, roll: number, seed = 0) {
  const [least, span] = TRUNK[kind], titan = isTitan(seed) ? capOf('bigcap', seed) : null, height = titan ? Math.min(20, Math.floor(titan.top - titan.deep * 0.6)) : least + Math.floor(roll * span);
  const [r, layers] = HEAD[kind];
  const trunk: Offset[] = [], leaves: Offset[] = [], girth = kind === 'great' || titan ? 2 : 0;
  for (let dy = 1; dy <= height; dy++) for (let dz = -girth; dz <= girth; dz++) for (let dx = -girth; dx <= girth; dx++) trunk.push([dx, dy, dz]);
  for (let l = 0; l < layers; l++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.abs(dx) + Math.abs(dz) <= r + (r === 1 ? 1 : 0) - (l === layers - 1 && r > 1 ? 1 : 0)) leaves.push([dx, height + l + (r ? 0 : 1), dz]);
  }
  return { trunk, leaves };
}
