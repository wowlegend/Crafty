// @vitest-environment jsdom
// render/caves/CaveGrowth.tsx: what grows in a cave comes to whoever walks in, whatever others are at meanwhile.
import { afterEach, expect, it, vi } from 'vitest';
import { whenLoaded } from '../_support/whenLoaded.js';
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// Growing takes a while: here until the test says so.
const asks = vi.hoisted(() => []);
vi.mock('../../src/render/caves/grow.ts', async (real) => {
  const all = await real();
  return { ...all, growCave: (ask) => new Promise((done) => { asks.push({ gone: [...ask.gone], done: () => done(all.growCave(ask)) }); }) };
});
vi.mock('../../src/render/surface.ts', async (real) => ({ ...await real(), surfacesHere: async () => [] }));
const { act } = await import('@react-three/fiber');
const { mountR3F } = await import('../gates/_r3f.jsx');
const { climateNoise, seedClimate } = await import('../../src/world/climate.ts');
const { cavesKnown, cavesNear } = await import('../../src/world/caves/where.ts');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');
const { CaveGrowth } = await import('../../src/render/caves/CaveGrowth.tsx');

let r;
afterEach(async () => { await r?.unmount(); });

it('comes while a friend builds at the other end of the world, and once more for what was dug out in the meantime', async () => {
  seedClimate(12345);
  while (!cavesKnown(climateNoise(), 0, 0, 700));
  const cave = cavesNear(climateNoise(), 0, 0, 700)[0], hall = cave.nodes[cave.hall];
  useGameStore.setState({ worldBlocks: new Map() });
  r = await mountR3F(<CaveGrowth cave={cave} />, { webgpu: true });
  r.three().camera.position.set(hall.x, hall.y + 1.6, hall.z);
  const stone = () => r.three().scene.getObjectByName('cave-stone')?.geometry.getAttribute('position');
  const put = (x, y, z, block) => act(async () => { useGameStore.setState((s) => ({ worldBlocks: new Map(s.worldBlocks).set(`${x}_${y}_${z}`, block) })); });
  const answer = (n) => act(async () => { asks[n].done(); for (let i = 0; i < 20; i++) await Promise.resolve(); });
  await r.step(30);
  await whenLoaded(() => asks[0]);
  for (let i = 0; i < 5; i++) await put(4000 + i, 60, 4000, 3);
  await answer(0);
  const whole = stone()?.array;
  expect(whole?.length, 'it is there').toBeGreaterThan(0);
  expect(asks, 'and was grown once').toHaveLength(1);

  const [x, y, z] = (await vi.importActual('../../src/render/caves/grow.ts')).growCave({ cave, gone: [], glows: [], fine: false }).roots;
  await put(x, y, z, 0);
  await put(4000, 61, 4000, 3);
  await whenLoaded(() => asks[1]); // what held on to rock that is gone goes
  await answer(1);
  expect(asks[1].gone).toContain(0);
  expect(stone().array.length).toBeLessThan(whole.length);
  expect(asks).toHaveLength(2);
}, 20_000);
