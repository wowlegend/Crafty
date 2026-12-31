// land.ts: the ground of a world that nobody's page holds, for the monsters a server walks. A page asks the mesh it draws; here there
// is none, so a column answers from what made it: the seed's own height, the tree or the cactus that grows there, a mission's rooms, the
// village's houses, and what players dug, felled and built. tests/net/open-land.test.js holds it to what the page's worker makes, column by column.
// Left out on purpose: boulders, which are no higher than a step or two, and what has no way in but a pick (the caves of the deep rock, the dungeons' halls).
import { columnSurface } from '../world/columnSurface.ts';
import { CHUNK_HEIGHT, CHUNK_SIZE, chunkOf } from '../world/chunkLayout.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import { plantCacti } from '../world/cactusSpots.ts';
import { CUT, isSolid, treeScale, trunkLeft, trunkRadius } from '../world/treeCut.ts';
import { plantChunk, treeCells, type TreeKind } from '../world/treePlanting.ts';
import { holeAt, openWater } from '../world/seaStacks.ts';
import { isStacked, makeWorldNoise, vegRandom } from '../world/worldNoise.ts';
import { floorInColumn, type FloorAt, type TopAt } from '../game/mobFloor.ts';
import { madeAt, madeBetween, wardAt } from '../missions/stamp.ts';
import { hollowIn } from '../missions/maps/cave.ts';
import { villageColumns } from '../render/villageGeometry.ts';
import { seaPlace } from '../sea/seaColumn.ts';
import { wallsIn } from '../world/groundIndex.ts';
import { cavesNear, floorAt, insideOf, type Cave } from '../world/caves/where.ts';

/** The most chunks kept: every land round two dozen players far apart. */
const KEPT = 1500;
/** Nothing is made under a surface deeper than this: a monster of the open land has no business there. */
const DEEP = 40;

/** A tree's trunk or a cactus: the cell it stands on, and the cells it is of, from there, lowest first. */
interface Grown { x: number; y: number; z: number; cells: readonly (readonly [dx: number, dy: number, dz: number])[]; tall: number; tree?: { kind: TreeKind; seed: number } }
/** `tree`: whether one of the land's own has its trunk in that column, a sapling too, which stops nobody. */
interface Chunk { top: Float32Array; tree: Uint8Array; grown: Map<number, Grown> }
/** The widest trunk reaches so far from its middle, cells. */
const GIRTH = 2;
/** How far a trunk's flat sides are from its middle, of how far its edges are (world/treeSpots.ts withTrunks). */
const EIGHT_SIDED = Math.cos(Math.PI / 8);

export function makeLand(seed: number) {
  const { noise2D } = makeWorldNoise(seed), stacked = isStacked(noise2D);
  const landAt = landBeforeMissions(noise2D), sea = seaPlace(noise2D, landAt), walled = wallsIn(...villageColumns());
  const hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt);
  const chunks = new Map<string, Chunk>();
  /** What players changed, by column, bottom first: y to the block there, 0 for dug out. */
  const changed = new Map<string, Map<number, number>>();
  const faces = new Map<string, readonly number[]>();
  let rev = 0;

  function chunkAt(cx: number, cz: number): Chunk {
    const key = `${cx}_${cz}`;
    const had = chunks.get(key);
    if (had) return had;
    const c: Chunk = { top: new Float32Array(CHUNK_SIZE * CHUNK_SIZE), tree: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE), grown: new Map() };
    const tops = new Map<number, { y: number; block: number }>();
    for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const s = columnSurface(noise2D, cx * CHUNK_SIZE + lx, cz * CHUNK_SIZE + lz), i = lx + lz * CHUNK_SIZE;
      c.top[i] = s.groundY;
      tops.set(i, { y: s.surfaceY, block: s.surfaceBlock });
    }
    const at = (x: number, z: number) => tops.get(x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE)!;
    const plant = (g: Grown) => {
      const wide = g.tree ? trunkRadius(g.tree.kind, g.tree.seed) * EIGHT_SIDED : 1;
      for (const [dx, , dz] of g.cells) {
        if (Math.hypot(dx, dz) > wide) continue; // a great trunk is round, and its cells are a square
        const lx = g.x + dx - cx * CHUNK_SIZE, lz = g.z + dz - cz * CHUNK_SIZE;
        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) c.grown.set(lx + lz * CHUNK_SIZE, g);
      }
    };
    for (const t of plantCacti({ noise2D, hash, cx, cz, surfaceAt: at })) plant({ x: t.x, y: at(t.x, t.z).y, z: t.z, tall: t.cells, cells: Array.from({ length: t.cells }, (_, i) => [0, i + 1, 0] as const) });
    for (const t of plantChunk({ noise2D, hash, cx, cz, surfaceAt: at })) {
      const cells = treeCells(t.kind, hash(t.x, t.z, 2), t.seed).trunk;
      for (const [dx, , dz] of cells) c.tree[t.x + dx - cx * CHUNK_SIZE + (t.z + dz - cz * CHUNK_SIZE) * CHUNK_SIZE] = 1;
      if (isSolid(t.kind)) plant({ x: t.x, y: at(t.x, t.z).y, z: t.z, cells, tall: cells[cells.length - 1][1], tree: t });
    }
    if (chunks.size >= KEPT) { const [oldest] = chunks.keys(); chunks.delete(oldest); }
    chunks.set(key, c);
    return c;
  }

  const lattice = (x: number, z: number) => { const cx = chunkOf(x), cz = chunkOf(z); return chunkAt(cx, cz).top[x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE]; };
  /** The slope itself at a point: a column's height is at its middle, half a cell up (world/smoothMesher.ts). */
  function height(px: number, pz: number) {
    const x = Math.floor(px - 0.5), z = Math.floor(pz - 0.5), u = px - 0.5 - x, v = pz - 0.5 - z;
    return 0.5 + (lattice(x, z) * (1 - u) + lattice(x + 1, z) * u) * (1 - v) + (lattice(x, z + 1) * (1 - u) + lattice(x + 1, z + 1) * u) * v;
  }

  const isChanged = (x: number, y: number, z: number) => changed.get(`${x}_${z}`)?.has(y) === true;
  /** How many cells of what grew there still stand, by the page worker's own rules for what falls when it is cut (world/treeCut.ts, cactusSpots.ts); a stump is one. */
  function stands({ x, y, z, cells, tall, tree }: Grown) {
    if (!changed.size) return tall;
    const dug = isChanged(x, y, z), cut = ([dx, dy, dz]: Grown['cells'][number]) => isChanged(x + dx, y + dy, z + dz);
    if (!tree) { const at = cells.findIndex(cut); return dug ? 0 : at < 0 ? tall : at; }
    const left = trunkLeft(cells.length, (i) => cells[i][1] - 1, (i) => cut(cells[i]), dug);
    return left === 'whole' ? tall : left === 'stump' ? 1 : 0;
  }

  /** The faces of a column that is more than bare land (game/mobFloor.ts), or null where it is no more. */
  function column(x: number, z: number): readonly number[] | null {
    const key = `${x}_${z}`;
    const cx = chunkOf(x), cz = chunkOf(z), i = x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE;
    const known = faces.get(key);
    if (known) return known.length ? known : null;
    const put = changed.get(key), grown = chunkAt(cx, cz).grown.get(i), trunk = grown ? stands(grown) : 0;
    /** Up to where it stands: what is wide stands on uneven ground. */
    const stem = grown && trunk ? grown.y + trunk : -1;
    /** A stump is as high as it was cut, and not a whole cell. */
    const stump = grown?.tree && trunk === 1 && grown.tall > 1 ? lattice(grown.x, grown.z) + 0.5 + CUT[grown.tree.kind][0] * treeScale(grown.tree.kind, grown.tree.seed) - 0.15 : null;
    const surface = Math.floor(lattice(x, z)), caves = cavesNear(noise2D, x + 0.5, z + 0.5, 0);
    /** The cave whose air is there: what world/caves/carve.ts takes out of the rock on every page. */
    const hollow = (y: number) => (y <= surface ? caves.find((c) => insideOf(c, x + 0.5, y + 0.5, z + 0.5) >= 0) : undefined);
    /** Where a rock in the sea is worn right through, by the page worker's own measure (world/terrain.worker.ts). */
    const worn = stacked && openWater(noise2D, (cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE) ? holeAt(noise2D, x, z) : null, wornFrom = worn ? worn.from : Infinity, wornTo = worn ? Math.min(worn.to, surface - 6) : -1;
    const made = madeBetween(noise2D, landAt, x, z), skull = hollowIn(sea, x, z);
    const bottom = Math.max(0, Math.floor(Math.min(surface - DEEP, made?.[0] ?? surface, wornFrom - 2, ...caves.map((c) => c.y0 - 1))));
    let out: number[] = [];
    if (put || trunk || made || skull || worn || caves.length) {
      const top = Math.min(CHUNK_HEIGHT - 1, Math.max(surface, stem, made?.[1] ?? 0, ...(put?.keys() ?? [])) + 1);
      let above = false, airOf: Cave | undefined;
      for (let y = top; y >= bottom; y--) {
        const m0 = made && y >= made[0] && y <= made[1] ? madeAt(noise2D, landAt, x, y, z) : null, own = m0 === 'stone' ? undefined : put?.get(y), m = own === undefined ? m0 : null; // a mission's stone wins, as on every page
        const cave = own === undefined && m === null ? hollow(y) : undefined;
        const solid = own !== undefined ? own > 0 : m !== null ? m !== 'air' : (y <= surface || y <= stem) && !cave && !skull?.(y) && !(y >= wornFrom && y <= wornTo);
        const bare = own === undefined && m === null;
        if (solid !== above) out.push(solid && bare && y === Math.max(surface, stem) && (y === surface || stump !== null) ? Math.max(lattice(x, z) + 0.5, stump ?? 0) : solid && airOf && bare ? floorAt(airOf, x + 0.5, y + 1.5, z + 0.5) : y + 1);
        above = solid;
        airOf = cave;
      }
    } else out = [];
    if (faces.size > 20000) faces.clear();
    faces.set(key, out);
    return out.length ? out : null;
  }

  const floor: FloorAt = (px, pz, feet, clearance, reach) => {
    if (walled(px, pz, feet, clearance, reach)) return Infinity;
    const c = column(Math.floor(px), Math.floor(pz));
    return c ? floorInColumn(c, feet, clearance, reach) : floorInColumn([height(px, pz)], feet, clearance, reach);
  };
  const top: TopAt = (px, pz) => column(Math.floor(px), Math.floor(pz))?.[0] ?? height(px, pz);

  return {
    /** Whether a tree of the land's own has its trunk in that column, standing or felled. */
    grew: (x: number, z: number) => { const cx = chunkOf(x), cz = chunkOf(z); return chunkAt(cx, cz).tree[x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE] > 0; },
    /** Whether that cell is a mission's own stone, which no pick digs. */
    stone: (x: number, y: number, z: number) => wardAt(noise2D, landAt, x, y, z) === 'stone',
    floor, top, rev: () => rev,
    /** What players changed in that column: heights, each with the block now there, 0 for none. */
    changedAt: (x: number, z: number): Iterable<readonly [number, number]> => changed.get(`${x}_${z}`) ?? [],
    /** Cells that changed: [x, y, z, block], null for one put back as it was made. */
    heard(cells: readonly (readonly [x: number, y: number, z: number, block: number | null])[]) {
      if (cells.length > 500) faces.clear();
      for (const [x, y, z, block] of cells) {
        const key = `${x}_${z}`, c = changed.get(key) ?? new Map<number, number>();
        if (block === null) c.delete(y); else c.set(y, block);
        if (c.size) changed.set(key, c); else changed.delete(key);
        // A tree is down in all its columns when it is cut in enough of them.
        if (faces.size) for (let dz = -2 * GIRTH; dz <= 2 * GIRTH; dz++) for (let dx = -2 * GIRTH; dx <= 2 * GIRTH; dx++) faces.delete(`${x + dx}_${z + dz}`);
      }
      rev += 1;
    },
  };
}
export type Land = ReturnType<typeof makeLand>;
