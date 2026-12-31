// land.ts: the ground of a world that nobody's page holds, for the monsters a server walks. A page asks the mesh it draws; here there
// is none, so a column answers from what made it: the seed's own height, the trunk of a tree that grows there, a mission's rooms, the
// village's houses, and what players dug and built. tests/net/open-land.test.js holds it to what the page's worker makes, column by column.
// Left out on purpose: boulders and cacti, and what has no way in but a pick (the caves of the deep rock, the dungeons' halls).
import { columnSurface } from '../world/columnSurface.ts';
import { CHUNK_HEIGHT, CHUNK_SIZE, chunkOf } from '../world/chunkLayout.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import { plantChunk, treeCells } from '../world/treePlanting.ts';
import { makeWorldNoise, vegRandom } from '../world/worldNoise.ts';
import { floorInColumn, type FloorAt, type TopAt } from '../game/mobFloor.ts';
import { madeAt, madeBetween } from '../missions/stamp.ts';
import { hollowIn } from '../missions/maps/cave.ts';
import { villageColumns } from '../render/villageGeometry.ts';
import { seaPlace } from '../sea/seaColumn.ts';
import { wallsIn } from '../world/groundIndex.ts';
import { cavesNear, floorAt, insideOf, type Cave } from '../world/caves/where.ts';

/** The most chunks kept: every land round two dozen players far apart. */
const KEPT = 1500;
/** Nothing is made under a surface deeper than this: a monster of the open land has no business there. */
const DEEP = 40;

interface Chunk { top: Float32Array; trunk: Uint8Array }

export function makeLand(seed: number) {
  const { noise2D } = makeWorldNoise(seed);
  const landAt = landBeforeMissions(noise2D), sea = seaPlace(noise2D, landAt), walled = wallsIn(...villageColumns());
  const hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt);
  const chunks = new Map<string, Chunk>();
  /** What players changed, by column, bottom first: y to the block there, 0 for dug out. */
  const changed = new Map<string, Map<number, number>>();
  const faces = new Map<string, readonly number[]>();
  let rev = 0;

  function chunkAt(cx: number, cz: number): Chunk {
    const key = `${cx}_${cz}`;
    let c = chunks.get(key);
    if (c) return c;
    c = { top: new Float32Array(CHUNK_SIZE * CHUNK_SIZE), trunk: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE) };
    const tops = new Map<number, { y: number; block: number }>();
    for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const s = columnSurface(noise2D, cx * CHUNK_SIZE + lx, cz * CHUNK_SIZE + lz), i = lx + lz * CHUNK_SIZE;
      c.top[i] = s.groundY;
      tops.set(i, { y: s.surfaceY, block: s.surfaceBlock });
    }
    const at = (x: number, z: number) => tops.get(x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE)!;
    for (const t of plantChunk({ noise2D, hash, cx, cz, surfaceAt: at })) {
      for (const [dx, dy, dz] of treeCells(t.kind, t.seed).trunk) {
        const lx = t.x + dx - cx * CHUNK_SIZE, lz = t.z + dz - cz * CHUNK_SIZE;
        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) c.trunk[lx + lz * CHUNK_SIZE] = Math.max(c.trunk[lx + lz * CHUNK_SIZE], dy);
      }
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

  /** The faces of a column that is more than bare land (game/mobFloor.ts), or null where it is no more. */
  function column(x: number, z: number): readonly number[] | null {
    const key = `${x}_${z}`;
    const cx = chunkOf(x), cz = chunkOf(z), i = x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE;
    const put = changed.get(key), trunk = chunkAt(cx, cz).trunk[i];
    const known = faces.get(key);
    if (known) return known.length ? known : null;
    const surface = Math.floor(lattice(x, z)), caves = cavesNear(noise2D, x + 0.5, z + 0.5, 0);
    /** The cave whose air is there: what world/caves/carve.ts takes out of the rock on every page. */
    const hollow = (y: number) => (y <= surface ? caves.find((c) => insideOf(c, x + 0.5, y + 0.5, z + 0.5) >= 0) : undefined);
    const made = madeBetween(noise2D, landAt, x, z), skull = hollowIn(sea, x, z);
    const bottom = Math.max(0, Math.floor(Math.min(surface - DEEP, made?.[0] ?? surface, ...caves.map((c) => c.y0 - 1))));
    let out: number[] = [];
    if (put || trunk || made || skull || caves.length) {
      const top = Math.min(CHUNK_HEIGHT - 1, Math.max(surface + trunk, made?.[1] ?? 0, ...(put?.keys() ?? [])) + 1);
      let above = false, airOf: Cave | undefined;
      for (let y = top; y >= bottom; y--) {
        const own = put?.get(y), m = made && y >= made[0] && y <= made[1] && own === undefined ? madeAt(noise2D, landAt, x, y, z) : null;
        const cave = own === undefined && m === null ? hollow(y) : undefined;
        const solid = own !== undefined ? own > 0 : m !== null ? m !== 'air' : y <= surface + trunk && !cave && !skull?.(y);
        const bare = own === undefined && m === null;
        if (solid !== above) out.push(solid && y === surface && !trunk && bare ? lattice(x, z) + 0.5 : solid && airOf && bare ? floorAt(airOf, x + 0.5, y + 1.5, z + 0.5) : y + 1);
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
    grew: (x: number, z: number) => { const cx = chunkOf(x), cz = chunkOf(z); return chunkAt(cx, cz).trunk[x - cx * CHUNK_SIZE + (z - cz * CHUNK_SIZE) * CHUNK_SIZE] > 0; },
    floor, top, rev: () => rev,
    /** What players changed in that column: heights, each with the block now there, 0 for none. */
    changedAt: (x: number, z: number): Iterable<readonly [number, number]> => changed.get(`${x}_${z}`) ?? [],
    /** Cells that changed: [x, y, z, block], null for one put back as it was made. */
    heard(cells: Iterable<readonly [x: number, y: number, z: number, block: number | null]>) {
      for (const [x, y, z, block] of cells) {
        const key = `${x}_${z}`, c = changed.get(key) ?? new Map<number, number>();
        if (block === null) c.delete(y); else c.set(y, block);
        if (c.size) changed.set(key, c); else changed.delete(key);
        faces.delete(key);
      }
      rev += 1;
    },
  };
}
export type Land = ReturnType<typeof makeLand>;
