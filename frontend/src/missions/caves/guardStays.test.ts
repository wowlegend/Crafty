import { beforeAll, expect, it } from 'vitest';
import { snapMob } from '../../game/localPath.ts';
import { shoveAgainstWalls } from '../../game/shove.ts';
import type { Mob } from '../../ecs/entity.ts';
import { createGroundIndex } from '../../world/groundIndex.js';
import { homeCaves } from '../../world/caves/where.ts';
import { climateNoise } from '../../world/climate.js';
import { chunkOf } from '../../world/chunkLayout.ts';
import { postOf } from './caves.ts';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../../../tests/_support/terrainWorker.js';

beforeAll(async () => { await loadTerrainWorker(); sendToWorker('init', { ground: 'smooth' }); });

// The worker's own ground round each cave, trees on the hill and all: a guard that leaves its hall cannot be beaten.
it.each([0, 1, 2])('pacing its hall and thrown against its walls, the guard of cave %i stays in it', (i) => {
  const c = homeCaves(climateNoise())[i], post = postOf(c), index = createGroundIndex(), { post: ask, received } = workerVerbIo({ onBroken: () => {} });
  for (let cx = chunkOf(c.x0) - 1; cx <= chunkOf(c.x1) + 1; cx++) for (let cz = chunkOf(c.z0) - 1; cz <= chunkOf(c.z1) + 1; cz++) ask({ type: 'generate', payload: { cx, cz } });
  for (const { type, payload } of received) if (type === 'chunk_mesh') index.setChunk(payload.cx, payload.cz, payload);
  let s = 77 + i;
  const random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lost: string[] = [];
  let furthest = 0;
  for (let fight = 0; fight < 300; fight++) {
    const e = { type: 'oreheart', position: { x: post.x, y: post.y + 0.5, z: post.z } } as Mob, p = e.position;
    let way = random() * Math.PI * 2;
    for (let step = 0; step < 300; step++) {
      if (random() < 0.05) way = random() * Math.PI * 2;
      const was = { ...p }, blow = random() < 0.05, a = way + random() - 0.5, far = blow ? 0.2 + random() * 1.4 : 0.05 + random() * 0.2;
      if (blow) shoveAgainstWalls(p, p.x + Math.cos(a) * far, p.z + Math.sin(a) * far, index.floorAt);
      else Object.assign(p, { x: p.x + Math.cos(a) * far, z: p.z + Math.sin(a) * far });
      snapMob(e, index.floorAt, index.topAt, 1);
      furthest = Math.max(furthest, Math.hypot(p.x - post.x, p.z - post.z));
      if (Math.abs(p.y - was.y) > 4) { lost.push(`from ${was.x.toFixed(1)}, ${was.y.toFixed(1)}, ${was.z.toFixed(1)} to ${p.y.toFixed(1)}`); break; }
    }
  }
  expect(lost.slice(0, 5), `${lost.length} of 300 fights`).toEqual([]);
  expect(furthest, 'SETUP: it went as far as the walls').toBeGreaterThan(6);
});

// Cave 0's own rock at 89.447, 15.491: two of its triangles met over that point, one of them steep, and were read 0.2 mm apart and in the wrong order.
it('there is no way down through the edge of two triangles inside the rock', () => {
  const index = createGroundIndex(), rock = [
    9, 53.67, 15, 9.6926, 53.54, 16, 9.6943, 53.53, 15,
    9.50553226, 37.4889679, 15.4895926, 9.71813393, 37.09338, 16.0139065, 9.69427776, 37.9153061, 16.0057526,
    8.96375179, 37.1173363, 15.0657673, 9.71813393, 37.09338, 16.0139065, 9.50553226, 37.4889679, 15.4895926,
    9, 12, 15, 10, 12, 16, 9, 12, 16,
    9, 7, 15, 9, 7.2, 16, 10, 7, 16,
  ];
  index.setChunk(0, 0, { positions: new Float32Array(rock), indices: new Uint32Array(rock.length / 3).map((_, i) => i) });
  index.setChunk(0, 1, { positions: new Float32Array(0), indices: new Uint32Array(0) });
  expect(index.floorAt(9.44682911619616, 15.49142569344573, 8), 'SETUP: the cave under it is there').toBeCloseTo(7.01, 1);
  expect(index.floorAt(9.44682911619616, 15.49142569344573, 35.9)).toBe(Infinity);
});
