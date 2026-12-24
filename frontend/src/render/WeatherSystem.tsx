import { lazySlot } from '../utils/late.ts';

// The weather and what it brings (render/WeatherLoop.tsx), fetched after the game has booted: a world opens in fair
// weather, which is what render/skyWeather.ts holds until it comes.
export const WeatherSystem = lazySlot(() => import('./WeatherLoop.tsx'));
// Asked for with the scene's code and not when the scene mounts: it moves the clouds, whose programs are the slowest to build of all the first
// picture shows.
if (typeof window !== 'undefined') import('./WeatherLoop.tsx').catch(() => {});
