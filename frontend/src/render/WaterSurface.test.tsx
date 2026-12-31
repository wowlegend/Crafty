// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { useGameStore } = await import('../store/useGameStore.jsx');
const { makeSkyFrame, sampleMood } = await import('./mood.ts');
const { skyWeather } = await import('./skyWeather.ts');
const { TIERS } = await import('./quality.js');
const { water } = await import('./waterNodes.ts');
const { WaterSurface, writeWaterLight } = await import('./WaterSurface.tsx');
const { seedClimate, surfaceBlockAt } = await import('../world/climate.ts');
const { SEA_LEVEL } = await import('../world/oceanProfile.ts');
const { GameMethods } = await import('../GameMethods.ts');

const before = useGameStore.getState();
afterEach(() => { skyWeather.rain = 0; useGameStore.setState({ qualityTier: before.qualityTier, renderDistancePin: before.renderDistancePin }); });

it('rings of rain lie on the water while rain falls, and never for a dark sky alone', () => {
  const light = (mood: number, rain: number) => { skyWeather.rain = rain; writeWaterLight(sampleMood(mood, 0.25, makeSkyFrame())); return water.rain.value; };
  expect(light(0.9, 1), 'a thunderstorm').toBe(1);
  expect(light(2, 0), 'the boss\'s sky, which is dry').toBe(0);
  expect(light(0.9, 0), 'a storm that falls as snow or blows as sand').toBe(0);
});

it('the water looks for the real bed as far as the ground is loaded, on a tablet that has climbed a tier too', async () => {
  const loaded = async (pin: 'low' | null) => {
    useGameStore.setState({ qualityTier: 'high', renderDistancePin: pin });
    const scene = await mountR3F(<WaterSurface />, { webgpu: true });
    await scene.step();
    await scene.unmount();
    return water.loaded.value;
  };
  expect(await loaded(null)).toBe(TIERS.high.renderDistance * 16);
  expect(await loaded('low'), 'a tablet keeps the distance it booted with').toBe(TIERS.low.renderDistance * 16);
});

it('whoever runs at the height of the sea throws up water where there is some, and not in a mine under dry land or a tunnel under the bed', async () => {
  seedClimate(12345);
  const find = (is: (ground: number, wet: boolean) => boolean) => { for (let x = -1500; x < 1500; x += 20) { const { groundY, isWater } = surfaceBlockAt(x, 300); if (is(groundY, isWater)) return x; } throw new Error('no such place'); };
  const land = find((g, wet) => !wet && g > 45), sea = find((g, wet) => wet && g < SEA_LEVEL - 4);
  const splash = vi.fn(), was = { ...GameMethods }, scene = await mountR3F(<WaterSurface />, { webgpu: true });
  GameMethods.scatter = { splash } as unknown as typeof GameMethods.scatter;
  const run = async (from: number, y: number, roof: boolean) => {
    GameMethods.castWorldRay = () => (roof ? { toi: 0.5 } : null);
    const at = { x: from, y: y + 0.9, z: 300 };
    useGameStore.setState({ qualityTier: 'low', playerRigidBodyRef: { current: { translation: () => at } } as never });
    scene.three().camera.position.set(from, y + 2, 300);
    splash.mockClear();
    for (let i = 0; i < 60; i++) { at.x += 0.1; await scene.step(); }
    return splash.mock.calls.length > 0;
  };
  expect([await run(sea, SEA_LEVEL - 0.2, false), await run(land, SEA_LEVEL - 0.2, true), await run(sea, SEA_LEVEL - 1.2, true)]).toEqual([true, false, false]);
  await scene.unmount();
  useGameStore.setState({ playerRigidBodyRef: null });
  Object.assign(GameMethods, { scatter: was.scatter, castWorldRay: was.castWorldRay });
});
