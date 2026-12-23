import { lazySlot } from '../utils/late.ts';

// The weather and what it brings (render/WeatherLoop.tsx), fetched after the game has booted: a world opens in fair
// weather, which is what render/skyWeather.ts holds until it comes.
export const WeatherSystem = lazySlot(() => import('./WeatherLoop.tsx'));
