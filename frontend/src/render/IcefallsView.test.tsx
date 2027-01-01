// @vitest-environment jsdom
// The ice of a frozen waterfall comes seconds after the land it hangs on, and may find somebody where it stands, or what they have built there.
import * as RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, expect, it, vi } from 'vitest';
import { job } from '../world/icefalls.job.ts';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
const physics = vi.hoisted(() => ({ world: null as unknown, rapier: null as unknown }));
vi.mock('@react-three/rapier', () => ({ useRapier: () => physics }));
vi.mock('../utils/helpers.ts', () => ({ helper: () => { const one = { onmessage: null as ((e: unknown) => void) | null, postMessage(ask: Parameters<typeof job>[0]) { job(ask, (data) => { one.onmessage?.({ data }); }); }, terminate() {} }; return one; } }));
vi.stubGlobal('Worker', class {});
await RAPIER.init();
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { climateNoise, seedClimate } = await import('../world/climate.ts');
const { groundOf, icefallIn } = await import('../world/icefalls.ts');
const { takenAt } = await import('../world/treeless.ts');
const { setPlayerPoint } = await import('../game/playerPoint.ts');
const { useGameStore } = await import('../store/useGameStore.tsx');
const { IcefallsGround, IcefallsView } = await import('./IcefallsView.tsx');

seedClimate(12345);
const at = groundOf(climateNoise()), fall = [...Array(80).keys()].map((i) => icefallIn(climateNoise(), (i % 10) - 5, Math.floor(i / 10) - 2, takenAt)).find((f) => f !== null)!;
/** Whoever stands at its foot, and the way from the cliff. */
const foot = fall.way[fall.lands + 2]!, back = fall.way.at(-1)!, far = Math.hypot(back.x - foot.x, back.z - foot.z), away = { x: (back.x - foot.x) / far, z: (back.z - foot.z) / far };
const stands = (off: number) => { const x = foot.x + away.x * off, z = foot.z + away.z * off; return { x, y: at(x, z) + 1.4, z }; };

let over = async () => {};
afterEach(() => over());
async function comes(blocks: [string, number][] = []) {
  useGameStore.setState({ worldBlocks: new Map(blocks) });
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  physics.world = world; physics.rapier = RAPIER;
  const r = await mountR3F(<><IcefallsView /><IcefallsGround /></>, { webgpu: true });
  over = () => r.unmount();
  const seen = async (hero: { x: number; y: number; z: number }) => {
    setPlayerPoint(hero);
    r.three().camera.position.set(hero.x + away.x * 3, hero.y + 1, hero.z + away.z * 3); // over the hero's shoulder, as they look at the ice
    await r.step(16);
    const its = ({ x, z }: { x: number; z: number }) => Math.hypot(x - fall.foot.x, z - fall.foot.z) < 0.01;
    return { ice: r.three().scene.getObjectsByProperty('name', 'icefall').some((m: { position: typeof hero }) => its(m.position)), solid: world.colliders.getAll().some((c) => its(c.translation())) };
  };
  return seen;
}

it('closes round nobody: a hero a save has put in it walks out first', async () => {
  const seen = await comes();
  expect(await seen(stands(0))).toEqual({ ice: true, solid: false });
  expect(await seen(stands(9))).toEqual({ ice: true, solid: true });
});

it('stands over the steps somebody laid at its foot, and keeps away from a house', async () => {
  const wall = (long: number, high: number) => Array.from({ length: long * high }, (_, i): [string, number] => { const x = Math.floor(foot.x - away.z * ((i % long) - long / 2)), z = Math.floor(foot.z + away.x * ((i % long) - long / 2)); return [`${x}_${Math.floor(at(x, z)) + 1 + Math.floor(i / long)}_${z}`, 3]; });
  expect((await (await comes(wall(4, 2)))(stands(9))).ice).toBe(true);
  await over();
  expect((await (await comes(wall(9, 5)))(stands(9))).ice).toBe(false);
});
