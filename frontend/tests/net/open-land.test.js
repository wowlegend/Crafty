// The ground a server's monsters walk on (src/open/land.ts) against the ground a page stands on, which its terrain worker makes: every column of a hundred
// odd chunks, by the fire, where a mission stands and out in the mountains; what grows there, whole and cut down; and what players dug and built.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadTerrainWorker, workerVerbIo } from '../_support/terrainWorker.js';
import { makeLand } from '../../src/open/land.ts';
import { missionSites, toWorld } from '../../src/missions/sites.ts';
import { riftSite } from '../../src/missions/rift/site.ts';
import { villageColumns } from '../../src/render/villageGeometry.ts';
import { seaPlace } from '../../src/sea/seaColumn.ts';
import { ISLANDS } from '../../src/sea/seaLand.ts';
import { climateNoise, seedClimate } from '../../src/world/climate.ts';
import { chunkOf } from '../../src/world/chunkLayout.ts';
import { createGroundIndex } from '../../src/world/groundIndex.ts';
import { landBeforeMissions } from '../../src/world/heightAt.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { TREE_KINDS, TREE_STRIDE } from '../../src/world/treeKinds.ts';
import { greatTreesNear } from '../../src/world/treePlanting.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { vegRandom } from '../../src/world/worldNoise.ts';
import { CARVED, SPRINGS, STACKED } from '../../src/world/worldSeed.ts';
import { holeAt } from '../../src/world/seaStacks.ts';

beforeAll(loadTerrainWorker);

/** The chunks round (x, z), `r` each way. */
const round = ({ x, z }, r) => Array.from({ length: (2 * r + 1) ** 2 }, (_, i) => [chunkOf(x) + (i % (2 * r + 1)) - r, chunkOf(z) + Math.floor(i / (2 * r + 1)) - r]);

describe.each([20260 + CARVED, 777 + CARVED + SPRINGS + STACKED])('in the world of seed %i', (seed) => {
  let land, page, at, io;
  /** The chunks that the worker made or made anew since, as the page has them. */
  const chunks = new Map();
  function drawn() {
    for (const m of io.received.splice(0)) {
      if (m.type === 'chunk_mesh') { chunks.set(`${m.payload.cx}_${m.payload.cz}`, m.payload); page.setChunk(m.payload.cx, m.payload.cz, m.payload); }
      if (m.type === 'tree_felled') land.heard(m.payload.cells.map((c) => [...c, 0]));
    }
  }
  beforeAll(() => {
    seedClimate(seed);
    land = makeLand(seed);
    page = createGroundIndex();
    page.setWalls(...villageColumns());
    const noise = climateNoise(), landAt = landBeforeMissions(noise), sea = seaPlace(noise, landAt), skull = ISLANDS.find((i) => i.id === 'skull'), sites = missionSites(noise, landAt);
    at = { fire: round({ x: 0, z: 0 }, 2), rift: round(riftSite(noise, landAt), 2), tower: round(sites.tower, 1), bell: round(sites.bell, 1), mirror: round(sites.mirror, 1), skull: round(toWorld(sea, skull.x, skull.z), 1),
      wilds: Array.from({ length: 60 }, (_, i) => [Math.round(Math.cos(i * 2.4) * (8 + i * 1.4)), Math.round(Math.sin(i * 2.4) * (8 + i * 1.4))]),
      desert: Array.from({ length: 4000 }, (_, i) => [Math.round(Math.cos(i * 2.4) * Math.sqrt(i) * 2), Math.round(Math.sin(i * 2.4) * Math.sqrt(i) * 2)]).filter(([cx, cz]) => columnSurface(noise, cx * 16 + 8, cz * 16 + 8).biome.flora === 'cactus').slice(0, 12),
      great: greatTreesNear(noise, (x, z, salt) => vegRandom(seed, x, z, salt), 0, 0, 600).slice(0, 3).map((t) => [chunkOf(t.x), chunkOf(t.z)]) };
    io = workerVerbIo({});
    io.post({ type: 'init', payload: { seed, ground: 'smooth' } });
    for (const [cx, cz] of Object.values(at).flat()) io.post({ type: 'generate', payload: { cx, cz } });
    drawn();
  }, 60_000);

  it('is as high as the page has it, and as what grows there', () => {
    const off = [], apart = [];
    for (const [where, chunks] of Object.entries(at)) for (const [cx, cz] of chunks) for (let i = 0; i < 256; i++) {
      const x = cx * 16 + (i & 15), z = cz * 16 + (i >> 4), theirs = page.topAt(x + 0.4, z + 0.4), ours = land.top(x + 0.5, z + 0.5), bare = page.topAt(x + 0.4, z + 0.4, true);
      // A boulder or a log is no more than a step, and left out here; a trunk is round there, and all of its column here.
      const like = Math.abs(ours - theirs) < 1 ? theirs : theirs - bare < 1.8 && !land.grew(x, z) ? bare : theirs;
      if (theirs === bare) apart.push(Math.abs(ours - theirs));
      if (ours > SEA_LEVEL && !(land.grew(x, z) && theirs === bare) && !(Math.abs(ours - like) < 1)) off.push(`${where} ${x}, ${z}: ${ours?.toFixed(1)} for the page's ${theirs?.toFixed(1)}`);
    }
    expect(off).toEqual([]);
    apart.sort((a, b) => a - b);
    expect([0.5, 0.95].map((share) => apart[Math.floor(apart.length * share)]).every((m, i) => m < [0.05, 0.3][i]), 'nearly everywhere to within a few centimetres').toBe(true);
  });

  it('lets nobody through a house, and stands feet nowhere that a page has none', () => {
    const off = [], [columns, foot] = villageColumns();
    for (const [x, z] of columns) if (land.floor(x + 0.5, z + 0.5, foot + 1) !== Infinity) off.push(`the house at ${x}, ${z}`);
    for (const [where, chunks] of Object.entries(at)) for (const [cx, cz] of chunks) for (let i = 0; i < 256; i += 3) {
      const x = cx * 16 + (i & 15), z = cz * 16 + (i >> 4), top = page.topAt(x + 0.4, z + 0.4, true);
      for (let feet = top + 1; feet > top - 40; feet -= 3) {
        const ours = land.floor(x + 0.5, z + 0.5, feet), theirs = Number.isFinite(ours) ? page.floorAt(x + 0.4, z + 0.4, ours + 0.5, 0) : where === 'skull' ? page.floorAt(x + 0.4, z + 0.4, feet) : ours;
        // The deep rock's own caves are solid to the server, and Skull Rock's, which has a mouth, is not.
        if (!land.grew(x, z) && page.topAt(x + 0.4, z + 0.4) === top && ours !== theirs && !(Math.abs(ours - theirs) < 2)) off.push(`${where} ${x}, ${z} from ${feet.toFixed(0)}: ${ours?.toFixed(1)} for the page's ${theirs?.toFixed(1)}`);
      }
    }
    expect(columns.length).toBeGreaterThan(80);
    expect(off.length, off.slice(0, 20).join('\n')).toBeLessThan(12); // where a cave's wall is met a cell apart
  });

  /** Where the two have another floor for feet on the ground at the middle of these columns. */
  const floors = (at, columns, by = land) => columns.flatMap(([x, z]) => {
    const feet = page.topAt(x + 0.4, z + 0.4, true), [ours, theirs] = [by, page].map((g) => (g.floor ?? g.floorAt)(x + (g === page ? 0.4 : 0.5), z + (g === page ? 0.4 : 0.5), feet, undefined, 1.9));
    return ours === theirs || Math.abs(ours - theirs) < 0.45 ? [] : [`${at} ${x}, ${z}: ${ours} for the page's ${theirs}`];
  });

  it('a tree is a wall while it stands, a stump when it is felled, and nothing when that is out', () => {
    const met = {}, off = [];
    for (const [cx, cz] of Object.values(at).flat()) {
      const { trees } = chunks.get(`${cx}_${cz}`);
      for (let i = 0; i < trees.length; i += TREE_STRIDE) {
        const kind = TREE_KINDS[trees[i + 3]], x = Math.floor(trees[i]), z = Math.floor(trees[i + 2]);
        if (kind === undefined || (met[kind] = (met[kind] ?? 0) + 1) > 6) continue;
        const columns = kind === 'great' ? Array.from({ length: 25 }, (_, n) => [x + (n % 5) - 2, z + Math.floor(n / 5) - 2]) : [[x, z]];
        const fell = (stump) => { io.post({ type: 'fell', payload: { cx, cz, x: x - cx * 16, z: z - cz * 16, stump, source: 'player' } }); drawn(); };
        off.push(...floors(kind, columns));
        fell(false);
        off.push(...floors(`${kind} felled`, columns));
        fell(true);
        off.push(...floors(`${kind} gone`, columns));
      }
    }
    expect(off).toEqual([]);
    expect(Object.keys(met)).toEqual(expect.arrayContaining(['oak', 'birch', 'pine', 'sapling', 'great']));
  });

  it('a cactus is a wall as high as what is left of it; a pit is a pit and a wall a wall; and a world that wakes has them all', () => {
    const edits = [], off = [], dig = (blockType, ...cells) => {
      io.post({ type: 'edit_cells', payload: { id: edits.length + 1, blockType, cells: cells.map(([x, y, z]) => ({ x, y, z })) } });
      for (const c of cells) edits.push([...c, blockType]);
      land.heard(cells.map((c) => [...c, blockType]));
      drawn();
    };
    // One that stands at a boulder has that under it, a step that only the page knows of.
    const over = (x, z) => page.topAt(x + 0.5, z + 0.5) - page.topAt(x + 0.5, z + 0.5, true), rock = (x, z) => over(x, z) > 0.2 && over(x, z) < 1.9;
    const cacti = at.desert.flatMap(([cx, cz]) => Array.from({ length: 256 }, (_, i) => [cx * 16 + (i & 15), cz * 16 + (i >> 4)])).filter(([x, z]) => over(x, z) > 1.9 && !Array.from({ length: 9 }, (_, i) => [x + (i % 3) - 1, z + Math.floor(i / 3) - 1]).some(([a, b]) => rock(a, b)));
    expect(cacti.length).toBeGreaterThan(5);
    off.push(...floors('cactus', cacti));
    for (const [n, [x, z]] of cacti.entries()) dig(0, [x, Math.floor(page.topAt(x + 0.5, z + 0.5, true)) + (n % 3 ? 1 : 2) - 1 + (page.topAt(x + 0.5, z + 0.5) % 1 > 0.001 ? 1 : 0), z]);
    off.push(...floors('cut cactus', cacti));
    const [[cx, cz]] = at.wilds, x = cx * 16 + 4, z = cz * 16 + 4, y = Math.floor(land.top(x + 0.5, z + 0.5) - 0.5);
    dig(0, [x, y, z], [x, y - 1, z], [x, y - 2, z], [x + 1, y, z], [x + 1, y - 1, z], [x + 1, y - 2, z]);
    dig(3, [x + 4, y + 1, z], [x + 4, y + 2, z], [x + 4, y + 3, z], [x + 7, y + 3, z], [x + 8, y + 3, z]);
    const own = [[x, z], [x + 1, z], [x + 4, z], [x + 7, z], [x + 8, z]];
    off.push(...floors('own', own));
    const woken = makeLand(seed);
    woken.heard(edits);
    off.push(...floors('own, woken', own, woken), ...floors('cut cactus, woken', cacti, woken));
    expect(off).toEqual([]);
  });
});

describe('a rock in the sea that is worn right through', () => {
  const seed = 20260 + CARVED + SPRINGS + STACKED;
  it('is open to a server too, from its sill to its arch, as every page has it', () => {
    seedClimate(seed);
    const land = makeLand(seed), page = createGroundIndex(), noise = climateNoise(), io = workerVerbIo({}), worn = new Set(), off = [];
    for (let x = -900; x < 900; x += 6) for (let z = -900; z < 900; z += 6) { columnSurface(noise, x, z); if (holeAt(noise, x, z)) worn.add(`${chunkOf(x)}_${chunkOf(z)}`); }
    io.post({ type: 'init', payload: { seed, ground: 'smooth' } });
    const some = [...worn].slice(0, 12).map((k) => k.split('_').map(Number));
    for (const [cx, cz] of some) for (let i = 0; i < 9; i++) io.post({ type: 'generate', payload: { cx: cx + (i % 3) - 1, cz: cz + Math.floor(i / 3) - 1 } });
    for (const m of io.received) if (m.type === 'chunk_mesh') page.setChunk(m.payload.cx, m.payload.cz, m.payload);
    let through = 0;
    for (const [cx, cz] of some) for (let i = 0; i < 256; i++) {
      const x = cx * 16 + (i & 15), z = cz * 16 + (i >> 4), hole = holeAt(noise, x, z);
      if (!hole || hole.to - hole.from < 4) continue;
      const feet = hole.from + 1.5, [ours, theirs] = [land.floor(x + 0.5, z + 0.5, feet, 1.8), page.floorAt(x + 0.4, z + 0.4, feet, 1.8)];
      through += 1;
      if (!(Math.abs(ours - theirs) < 1.2)) off.push(`${x}, ${z} from ${feet}: ${ours} for the page's ${theirs}`);
    }
    expect(through).toBeGreaterThan(100);
    expect(off.length, `${off.length} of ${through}\n${off.slice(0, 20).join('\n')}`).toBeLessThan(through / 20);
  }, 60_000);
});
