// @vitest-environment jsdom
// The terraced fields are ground that anybody may dig: no water hangs over a pit in them, and no wall stands where its bank was.
import { afterEach, expect, it, vi } from 'vitest';
import type { Mesh } from 'three';
import { job } from '../world/fields.job.ts';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
vi.mock('../utils/helpers.ts', () => ({ helper: () => { const one = { onmessage: null as ((e: unknown) => void) | null, postMessage(ask: Parameters<typeof job>[0]) { job(ask, (data) => { one.onmessage?.({ data }); }); }, terminate() {} }; return one; } }));
vi.stubGlobal('Worker', class {});
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { climateNoise, seedClimate, surfaceBlockAt } = await import('../world/climate.ts');
const { setPlayerPoint } = await import('../game/playerPoint.ts');
const { fieldsWithin } = await import('../world/heightAt.ts');
const { fieldAt } = await import('../world/terraces.ts');
const { FIRST_WORLD_SEED } = await import('../world/worldSeed.ts');
const { useGameStore } = await import('../store/useGameStore.tsx');
const { FieldsView } = await import('./FieldsView.tsx');

let over = async () => {};
afterEach(() => over());

it('goes from over a pit, and leaves a hole of one cell as a deeper pool; and a bank that is dug away takes its wall with it', async () => {
  seedClimate(FIRST_WORLD_SEED);
  const noise = climateNoise(), t = fieldsWithin(noise, 0, 0, 560)[0]!, r = await mountR3F(<FieldsView tier="low" />, { webgpu: true });
  over = () => r.unmount();
  const { scene, camera } = r.three(), part = (name: string) => scene.getObjectByName(name) as Mesh;
  /** Whether a face of it lies over or stands in the middle of the column (x, z), and how many it has. */
  const has = (name: string, x: number, z: number) => {
    const { geometry: g } = part(name), p = g.getAttribute('position'), i = g.index!, px = x + 0.5 - t.x, pz = z + 0.5 - t.z;
    for (let k = 0; k < i.count; k += 3) {
      const [a, b, c] = [0, 1, 2].map((n) => i.getX(k + n)) as [number, number, number], side = (m: number, n: number) => Math.sign((p.getX(n) - p.getX(m)) * (pz - p.getZ(m)) - (p.getZ(n) - p.getZ(m)) * (px - p.getX(m)));
      if (side(a, b) === side(b, c) && side(b, c) === side(c, a)) return true;
    }
    return false;
  };
  // A place out in the water of a field, and the top of a bank over a wall.
  const wet = (x: number, z: number) => fieldAt(noise, t, x, z, 0).water;
  let pit = [0, 0] as [number, number], bank = pit;
  for (let x = t.x - 90; x < t.x + 90; x += 3) for (let z = t.z - 90; z < t.z + 90; z += 3) {
    if (!pit[0] && wet(x, z) && [-3, 0, 3].every((a) => [-3, 0, 3].every((b) => wet(x + a, z + b) === wet(x, z)))) pit = [x, z];
  }
  setPlayerPoint({ x: t.x, y: 60, z: t.z });
  camera.position.set(t.x, 60, t.z);
  await r.step(31);
  for (let x = t.x - 90; x < t.x + 90 && !bank[0]; x++) for (let z = t.z - 90; z < t.z + 90 && !bank[0]; z++) if (surfaceBlockAt(x, z).surfaceY === t.y + 8 && !wet(x, z) && has('field walls', x, z)) bank = [x, z];
  expect([has('field water', ...pit), has('field walls', ...bank)], 'SETUP').toEqual([true, true]);
  camera.position.setX(t.x + 500); await r.step(1);
  expect(has('field walls', ...bank), 'SETUP: from afar').toBe(true);
  camera.position.setX(t.x);
  const digs = async (...cells: [x: number, y: number, z: number][]) => { useGameStore.setState(({ worldBlocks }) => ({ worldBlocks: new Map([...worldBlocks, ...cells.map(([x, y, z]): [string, number] => [`${x}_${y}_${z}`, 0])]) })); await r.step(31); };
  const top = surfaceBlockAt(...pit).surfaceY, before = part('field water').geometry.index!.count;
  await digs([pit[0], top, pit[1]]);
  expect(has('field water', ...pit)).toBe(true);
  await digs([pit[0], top - 1, pit[1]]);
  expect(has('field water', ...pit)).toBe(false);
  expect(has('field water', pit[0] + 2, pit[1]) && has('field water', pit[0], pit[1] + 1)).toBe(true);
  expect(part('field water').geometry.index!.count - before, 'two strips where there was one').toBe(6);
  await digs([bank[0], t.y + 8, bank[1]]);
  expect(has('field walls', ...bank)).toBe(false);
  camera.position.setX(t.x + 500); await r.step(1);
  expect(has('field walls', ...bank), 'nor from afar').toBe(false);
  expect(scene.getObjectsByProperty('name', 'field water')).toHaveLength(1);
});
