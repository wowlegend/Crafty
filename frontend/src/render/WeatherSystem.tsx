import { lazy, Suspense } from 'react';

// The weather and what it brings (render/WeatherLoop.jsx), fetched after the game has booted: a world opens in fair
// weather, which is what render/skyWeather.js holds until it comes. Its own boundary, so the fetch never hides the world.
const WeatherLoop = lazy(() => import('./WeatherLoop.tsx'));
export const WeatherSystem = () => <Suspense fallback={null}><WeatherLoop /></Suspense>;
