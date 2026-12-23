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
