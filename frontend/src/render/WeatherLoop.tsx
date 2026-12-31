import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { registerTestHook } from '../devtest/testBridge.ts';
import { fallsOn } from '../game/weather.ts';
import { createStormBed } from '../audio/stormBed.ts';
import { getAudioBridge } from '../audio/audioBridge.ts';
import { shelter, weatherThrough } from '../audio/shelter.ts';
import { getClimateSeed, lawHere, surfaceBlockAt } from '../world/climate.ts';
import { realDelta } from '../game/worldClock.ts';
import { skyWeather } from './skyWeather.ts';
import { advanceWeather, holdWeather } from './weatherFront.ts';
import { breathe, countryAt, type Country } from './countryAir.ts';
import { SkyLife } from './SkyLife.tsx';
import type { WeatherKind } from '../game/weather.ts';

// THE WEATHER, once a frame: the plan for the hour (game/weather.ts) over the country the player stands in, into
// render/skyWeather.ts, which everything that shows it reads; the storm's darkening of the light (weatherMoodBoost), its
// sound and its notice. What falls is drawn by render/SkyLife.tsx.

/** Where a country's air is asked of round the player, metres: a border is walked through and not stepped over. The land's lowest there is where
 *  its mist lies: a village on a hill has its own valley under it, and so has a pass between two mountains. */
const ROUND = [70, 150].flatMap((r, i) => Array.from({ length: 8 }, (_, k) => { const a = ((k + i / 2) / 8) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] as const; }));
/** Further than anybody goes in a frame: they are somewhere else, and its air is there at once. */
const LEAP_M = 60;

export default function WeatherLoop() {
  const country = useMemo(() => ({ cold: 0, dry: 0, due: 0, known: false, round: [] as Country[], ground: 0, valley: 0, turn: 0, x: 0, z: 0 }), []);
  const bed = useRef<(NonNullable<ReturnType<typeof createStormBed>> & { level?: number; kept?: number }) | null>(null);
  const told = useRef<'fair' | 'rain' | 'snow' | 'dust' | 'clear'>('fair');
  const heard = useRef(0); // the boost the store last heard from here: a value pinned there by a test stands until it changes

  useEffect(() => {
    if (import.meta.env.DEV) registerTestHook('holdWeather', (kind: WeatherKind | null) => { holdWeather(kind); return skyWeather.held; });
    return () => bed.current?.stop();
  }, []);

  useFrame((_, frameDelta) => {
    const st = useGameStore.getState();
    const pos = st.playerPosition;
    if (!pos) return;
    const delta = realDelta(frameDelta); // the sky does not stop for a hitstop
    const leapt = Math.hypot(pos.x - country.x, pos.z - country.z) > LEAP_M;
    country.x = pos.x; country.z = pos.z;
    if (leapt) country.due = country.turn = 0;
    country.due -= delta;
    if (country.due <= 0) {
      country.due = 0.7;
      const here = surfaceBlockAt(pos.x, pos.z), falls = fallsOn(here);
      country.ground = here.groundY;
      if (country.turn++ % 2 === 0) {
        const mirror = lawHere() === 'mirror', about = ROUND.map(([x, z]) => surfaceBlockAt(pos.x + x, pos.z + z));
        country.round = [...Array<Country>(6).fill(countryAt(here, mirror)), ...about.map((at) => countryAt(at, mirror))];
        country.valley = about.map((p) => p.groundY).sort((a, b) => a - b)[2]!; // not the very lowest, which may be a pit
      }
      country.cold = falls === 'snow' ? 1 : 0;
      country.dry = falls === 'none' ? 1 : 0;
    }
    advanceWeather({ gameTime: st.gameTime, seed: getClimateSeed(), delta, country, snap: !country.known });
    breathe(country.round, country.ground, country.valley, country.known && !leapt ? delta : Infinity);
    country.known = true;

    // The store hears of it in steps the eye cannot see: a write a frame would wake every subscriber.
    const w = skyWeather;
    const boost = w.storm < 0.01 ? 0 : w.storm;
    if (Math.abs(boost - heard.current) > 0.02 || (boost === 0) !== (heard.current === 0)) { heard.current = boost; st.setWeatherMoodBoost(boost); }

    const { loud: kept, cut } = weatherThrough(shelter), falls = Math.min(1, Math.max(w.rain, w.snow * 0.35, w.dust * 0.7) * 0.9), loud = falls * kept;
    const { ctx, busInput } = getAudioBridge();
    if (ctx && busInput) {
      if (!bed.current && falls > 0.05) bed.current = createStormBed(ctx, busInput);
      const b = bed.current;
      if (b && falls > 0.05) {
        if (!b.active) { b.start(); b.level = 0; }
        if (Math.abs(loud - (b.level ?? 0)) > 0.06 || Math.abs(kept - (b.kept ?? 1)) > 0.03) {
          b.setIntensity(loud, cut, kept === (b.kept ?? 1) ? 1.2 : 0.35);
          b.level = loud; b.kept = kept;
        }
      } else if (b?.active) b.stop();
    }

    // One notice as a front arrives and one as it goes.
    const now = w.rain > 0.2 ? 'rain' : w.snow > 0.35 ? 'snow' : w.dust > 0.3 ? 'dust' : Math.max(w.rain, w.snow, w.dust) < 0.06 ? 'clear' : null;
    if (now && now !== told.current) {
      const from = told.current;
      told.current = now;
      if (now !== 'clear') st.addNotification?.(`notice.weather.${now}`, 'info');
      else if (from !== 'fair') st.addNotification?.('notice.weather.clear', 'success');
    }
  });
  return <SkyLife />;
}
