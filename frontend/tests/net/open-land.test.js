// The ground a server's monsters walk on (src/open/land.ts) against the ground a page stands on, which its terrain worker makes: every column of a hundred
// odd chunks, by the fire, where a mission stands and out in the mountains.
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
import { CARVED } from '../../src/world/worldSeed.ts';

beforeAll(loadTerrainWorker);

/** The chunks round (x, z), `r` each way. */
const round = ({ x, z }, r) => Array.from({ length: (2 * r + 1) ** 2 }, (_, i) => [chunkOf(x) + (i % (2 * r + 1)) - r, chunkOf(z) + Math.floor(i / (2 * r + 1)) - r]);

describe.each([20260 + CARVED, 777 + CARVED])('in the world of seed %i', (seed) => {
  let land, page, at;
  beforeAll(() => {
    seedClimate(seed);
    land = makeLand(seed);
    page = createGroundIndex();
    page.setWalls(...villageColumns());
    const noise = climateNoise(), landAt = landBeforeMissions(noise), sea = seaPlace(noise, landAt), skull = ISLANDS.find((i) => i.id === 'skull'), sites = missionSites(noise, landAt);
    at = { fire: round({ x: 0, z: 0 }, 2), rift: round(riftSite(noise, landAt), 2), tower: round(sites.tower, 1), bell: round(sites.bell, 1), mirror: round(sites.mirror, 1), skull: round(toWorld(sea, skull.x, skull.z), 1),
      wilds: Array.from({ length: 60 }, (_, i) => [Math.round(Math.cos(i * 2.4) * (8 + i * 1.4)), Math.round(Math.sin(i * 2.4) * (8 + i * 1.4))]) };
    const io = workerVerbIo({});
    io.post({ type: 'init', payload: { seed, ground: 'smooth' } });
    for (const [cx, cz] of Object.values(at).flat()) io.post({ type: 'generate', payload: { cx, cz } });
    for (const m of io.received) if (m.type === 'chunk_mesh') page.setChunk(m.payload.cx, m.payload.cz, m.payload);
  }, 60_000);

  it('is as high as the page has it, wherever nothing grows', () => {
    const off = [], apart = [];
    for (const [where, chunks] of Object.entries(at)) for (const [cx, cz] of chunks) for (let i = 0; i < 256; i++) {
      const x = cx * 16 + (i & 15), z = cz * 16 + (i >> 4), theirs = page.topAt(x + 0.4, z + 0.4, true), ours = land.top(x + 0.5, z + 0.5);
      if (!land.grew(x, z)) apart.push(Math.abs(ours - theirs));
      if (!land.grew(x, z) && !(Math.abs(ours - theirs) < 1)) off.push(`${where} ${x}, ${z}: ${ours?.toFixed(1)} for the page's ${theirs?.toFixed(1)}`);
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
        if (!land.grew(x, z) && ours !== theirs && !(Math.abs(ours - theirs) < 2)) off.push(`${where} ${x}, ${z} from ${feet.toFixed(0)}: ${ours?.toFixed(1)} for the page's ${theirs?.toFixed(1)}`);
      }
    }
    expect(columns.length).toBeGreaterThan(80);
    expect(off.length, off.slice(0, 20).join('\n')).toBeLessThan(12); // where a cave's wall is met a cell apart
  });
});
