import { afterEach, expect, it } from 'vitest';
import { makeSkyFrame, sampleMood } from './mood.ts';
import { skyWeather } from './skyWeather.ts';
import { water } from './waterNodes.ts';
import { writeWaterLight } from './WaterSurface.tsx';

afterEach(() => { skyWeather.rain = 0; });

it('rings of rain lie on the water while rain falls, and never for a dark sky alone', () => {
  const light = (mood: number, rain: number) => { skyWeather.rain = rain; writeWaterLight(sampleMood(mood, 0.25, makeSkyFrame())); return water.rain.value; };
  expect(light(0.9, 1), 'a thunderstorm').toBe(1);
  expect(light(2, 0), 'the boss\'s sky, which is dry').toBe(0);
  expect(light(0.9, 0), 'a storm that falls as snow or blows as sand').toBe(0);
});
