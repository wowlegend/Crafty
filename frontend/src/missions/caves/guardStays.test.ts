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
it.each([0, 1, 2])('thrown against its walls all through a fight, the guard of cave %i stays in its hall', (i) => {
  const c = homeCaves(climateNoise())[i], post = postOf(c), index = createGroundIndex(), { post: ask, received } = workerVerbIo({ onBroken: () => {} });
  for (let cx = chunkOf(c.x0) - 1; cx <= chunkOf(c.x1) + 1; cx++) for (let cz = chunkOf(c.z0) - 1; cz <= chunkOf(c.z1) + 1; cz++) ask({ type: 'generate', payload: { cx, cz } });
  for (const { type, payload } of received) if (type === 'chunk_mesh') index.setChunk(payload.cx, payload.cz, payload);
  let s = 77 + i;
  const random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lost: string[] = [];
  let furthest = 0;
  for (let fight = 0; fight < 200; fight++) {
    const e = { type: 'oreheart', position: { x: post.x, y: post.y + 0.5, z: post.z } } as Mob, p = e.position, way = random() * Math.PI * 2;
    for (let blow = 0; blow < 25; blow++) {
      const was = { ...p }, a = way + (random() - 0.5) * 2, far = 0.2 + random() * 1.4;
      shoveAgainstWalls(p, p.x + Math.cos(a) * far, p.z + Math.sin(a) * far, index.floorAt);
      snapMob(e, index.floorAt, index.topAt, 1);
      furthest = Math.max(furthest, Math.hypot(p.x - post.x, p.z - post.z));
      if (Math.abs(p.y - was.y) > 4) { lost.push(`from ${was.x.toFixed(1)}, ${was.y.toFixed(1)}, ${was.z.toFixed(1)} to ${p.y.toFixed(1)}`); break; }
    }
  }
  expect(lost.slice(0, 5), `${lost.length} of 200 fights`).toEqual([]);
  expect(furthest, 'SETUP: it was thrown as far as the walls').toBeGreaterThan(6);
});
