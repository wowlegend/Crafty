// LightningDriver: when lightning strikes, where, how bright it is this frame, and its thunder. Every number of the flash
// lives in game/lightning.js. It writes `lightningFlashRef` (Atmosphere adds it to the sky's light) and render/
// skyWeather.js `strikeNow` (the bolt itself and the cloud it lights, drawn by render/SkyLife.jsx), and plays the thunder
// after the time sound takes to arrive. Between strokes, far cloud glows from inside with no bolt and no thunder.
//
// Game-Loop Isolation: one useFrame, transient refs and getState() only, so a flash never re-renders React. Times are
// WORLD ms, so a hitstop or a pause holds the next strike and a thunder in flight like the rest of the world. Their light is
// not: it runs out in real time, or a pause within a third of a second of a strike would leave the land lit white.
import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.tsx';
import { realDelta, worldNow } from '../game/worldClock.ts';
import { mayLight } from '../game/flashes.ts';
import { nextStrikeIn, flashLight, thunderDelayMs } from '../game/lightning.ts';
import { lightningFlashRef, moodRef } from './mood.ts';
import { skyWeather, strikeNow } from './skyWeather.ts';
import { surfaceBlockAt } from '../world/climate.ts';

/** How far away a strike lands, m: near enough to feel, far enough that the crack arrives after the flash. */
const STRIKE_NEAR_M = 250;
const STRIKE_FAR_M = 1400;
/** Where the thunder is voiced: a point this far toward the strike, so it comes from the right side of the sky. */
const VOICE_AT_M = 40;
/** Most strokes fall somewhere the player is looking. */
const SEEN_SHARE = 0.7;
const SEEN_HALF_ANGLE = 0.7;
/** The glow inside far cloud, which swells once and sinks: its length, its brightest, and the wait between two, ms. */
const SHEET_MS = 900;
const SHEET_PEAK = 0.75;
const SHEET_GAP = [2200, 6500] as const;
/** What finds the view just lit by something else waits so long, and asks again. */
const WAITS_MS = 300;

export function LightningDriver() {
  const camera = useThree((s) => s.camera);
  const nextAt = useRef<number | null>(null); // world ms of the next strike (null: none scheduled)
  /** Cracks in flight: when each arrives, from which way, how low. */
  const thunder = useRef<{ at: number; dir: [x: number, z: number]; rate: number }[]>([]);
  const nextSheet = useRef(0);
  const lit = useRef({ strike: Infinity, sheet: Infinity }); // ms each light has been running

  useFrame((_, frameDelta) => {
    const st = useGameStore.getState();
    const now = worldNow();
    const ms = realDelta(frameDelta) * 1000;
    lit.current.strike += ms;
    lit.current.sheet += ms;
    const storm = skyWeather.lightning > 0.45;
    if (!storm) nextAt.current = null;
    else if (nextAt.current === null) nextAt.current = now + nextStrikeIn(Math.random, { storm });

    if (nextAt.current !== null && now >= nextAt.current && !mayLight('great')) nextAt.current = now + WAITS_MS;
    if (nextAt.current !== null && now >= nextAt.current) {
      lit.current.strike = 0;
      nextAt.current = now + nextStrikeIn(Math.random, { storm });
      const dist = STRIKE_NEAR_M + Math.random() * (STRIKE_FAR_M - STRIKE_NEAR_M);
      const look = camera.matrixWorld.elements;
      const a = Math.random() < SEEN_SHARE
        ? Math.atan2(-look[10], -look[8]) + (Math.random() * 2 - 1) * SEEN_HALF_ANGLE
        : Math.random() * Math.PI * 2;
      strikeNow.id += 1;
      strikeNow.bolt = skyWeather.dust < 0.5 && skyWeather.snow < 0.5; // blown sand and snow only glow
      strikeNow.dist = dist;
      strikeNow.x = camera.position.x + Math.cos(a) * dist;
      strikeNow.z = camera.position.z + Math.sin(a) * dist;
      strikeNow.ground = surfaceBlockAt(strikeNow.x, strikeNow.z).surfaceY;
      // Farther strikes crack lower: the air eats the highs first.
      thunder.current.push({ at: now + thunderDelayMs(dist), dir: [Math.cos(a), Math.sin(a)], rate: 1 - (dist / STRIKE_FAR_M) * 0.35 });
    }

    // A storm that ends mid-flash still finishes its decay: the flash reads the last strike, not the weather.
    lightningFlashRef.current = flashLight(lit.current.strike, st.juiceIntensity);
    strikeNow.flash = lightningFlashRef.current;

    // The boss's sky is lit from within all through the fight.
    const dread = Math.min(1, Math.max(0, moodRef.current - 1));
    const charge = Math.max(skyWeather.lightning, dread);
    if (charge > 0.05 && now >= nextSheet.current && !mayLight('glint')) nextSheet.current = now + WAITS_MS;
    if (charge > 0.05 && now >= nextSheet.current) {
      lit.current.sheet = 0;
      nextSheet.current = now + SHEET_GAP[0] + Math.random() * SHEET_GAP[1];
      const a = Math.random() * Math.PI * 2;
      Object.assign(strikeNow.sheet, { x: Math.cos(a), y: 0.06 + Math.random() * (0.14 + 0.5 * dread), z: Math.sin(a) });
    }
    const far = lit.current.sheet / SHEET_MS;
    strikeNow.sheet.flash = far < 1 ? SHEET_PEAK * charge * Math.sin(Math.PI * far) * st.juiceIntensity : 0;

    for (let i = thunder.current.length - 1; i >= 0; i--) {
      const t = thunder.current[i];
      if (now < t.at) continue;
      thunder.current.splice(i, 1);
      const p = camera.position;
      st.playSpatialSound?.('thunder', [p.x + t.dir[0] * VOICE_AT_M, p.y + 20, p.z + t.dir[1] * VOICE_AT_M], t.rate, VOICE_AT_M, false);
    }
  });
  return null;
}
