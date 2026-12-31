import { beforeAll, expect, it } from 'vitest';
import { groundUnder } from '../../src/motion/ground.ts';
import { looseUnder } from '../../src/scatter/whoWalks.ts';
import { Tracks, type Tread } from '../../src/scatter/tracks.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { createGroundIndex } from '../../src/world/groundIndex.ts';

// The land as its worker makes it: the worker takes `self` at import, so it runs behind a stand-in (as in tests/gates/smooth-ground-floor-gates.test.js).
interface Mail { type: string; payload: { cx: number; cz: number } }
const posted: Mail[] = [], page = globalThis as { self?: unknown };
const desk: { postMessage(m: Mail): void; onmessage: ((e: { data: unknown }) => void) | null } = { postMessage: (m) => { posted.push(m); }, onmessage: null };
const behind = (what: () => void) => { page.self = desk; try { what(); } finally { delete page.self; } };
beforeAll(async () => { page.self = desk; try { await import('../../src/world/terrain.worker.js' as string); } finally { delete page.self; } });

it('whoever walks over the snow country leaves a print at every step', () => {
  const send = (type: string, payload: object) => behind(() => desk.onmessage!({ data: { type, payload } }));
  send('init', { ground: 'smooth' }); send('load_modifications', { modifications: [] });
  for (let cx = 0; cx <= 2; cx++) for (let cz = 20; cz <= 22; cz++) send('generate', { cx, cz });
  const land = createGroundIndex();
  for (const { type, payload } of posted) if (type === 'chunk_mesh') land.setChunk(payload.cx, payload.cz, payload as never);
  useGameStore.setState({ getMobFloor: land.floorAt } as never);
  const feet: Tread[] = [], tracks = new Tracks(looseUnder, groundUnder, (t) => { if (t.foot) feet.push(t); });
  let y = 80;
  for (let z = 325; z < 360; z += 0.12) {
    y = groundUnder(20, z, y + 1) ?? y;
    tracks.step(1 / 60); tracks.walks('hero', { x: 20, y, z, foot: 'boot', size: 0.4, wide: 0.14, long: 0 });
  }
  expect(feet.length).toBeGreaterThan(22); // a run's step is 1.06 metres
});
