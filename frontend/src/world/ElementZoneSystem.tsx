import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { mobsQuery } from '../ecs/world.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { makeZoneRegistry, spawnZone, stepZones, clearZones, tickZoneEffects, consumeZoneRequest } from '../game/elementZones.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';

const AI_TICK_SEC = 1 / 15; // the bridge cadence (the SquadAISystem stencil)
const FX_TICK_SEC = 0.3;    // zone effects at ~3.3Hz — the React-thrash damper (<=4Hz, load-bearing)
const FX_MIN_GAP_SEC = 0.25; // the damper's bound: two effects ticks are never closer than 4 Hz's period of world time

// the LIVE registry — owned here (M6's render reads it transiently; tests own their own instances)
const liveZones = makeZoneRegistry();
export function getLiveZones() { return liveZones; }

/**
 * ElementZoneSystem: the ground a comet's dash left alight burns who stands on it. The rules are game/elementZones.ts;
 * this is plumbing: the accumulator, the ask consumed, the dawn-clear, and the capture gate.
 */
export function ElementZoneSystem() {
  const accumRef = useRef(0);
  const fxAccumRef = useRef(0);
  const fxSinceRef = useRef(0); // world seconds since the last effects tick
  const prevIsDayRef = useRef(true);
  const dayMotifPlayedRef = useRef(false); // music-motif v2: the stinger plays on the DAY'S FIRST zone only

  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // zones stop ticking through a hitstop (R2.6)
    if (isCaptureMode()) return;
    const store = useGameStore.getState();

    // the dawn contract: zones never survive the night->day flip
    if (store.isDay && !prevIsDayRef.current) { clearZones(liveZones); dayMotifPlayedRef.current = false; }
    prevIsDayRef.current = store.isDay;

    accumRef.current += delta;
    if (accumRef.current < AI_TICK_SEC) return;
    // The tick credits the world time it spans, not a fixed 1/15 s: below 15 fps every frame is a tick, so a fixed credit
    // would tie the effects' cadence to the frame count while the zone's life runs on the world clock.
    const tickSec = accumRef.current;
    accumRef.current = 0;

    // Seconds on the WORLD clock: R3F's clock runs through a pause and a hitstop, so a zone stamped on it would expire
    // on the first tick after a hold longer than its life.
    const now = worldNow() / 1000;
    const req = consumeZoneRequest();
    if (req) {
      const z = spawnZone(liveZones, req, now);
      if (store.playSpatialSound) {
        store.playSpatialSound('ignite', [z.pos.x, z.pos.y, z.pos.z], 1, 30);
        // the stinger on the day's FIRST zone
        if (!dayMotifPlayedRef.current) {
          dayMotifPlayedRef.current = true;
          store.playSpatialSound('motifElemancer', [z.pos.x, z.pos.y, z.pos.z], 1, 40);
        }
      }
    }
    stepZones(liveZones, now);

    if (liveZones.zones.length === 0) return;

    fxAccumRef.current += tickSec;
    fxSinceRef.current += tickSec;
    if (fxAccumRef.current < FX_TICK_SEC || fxSinceRef.current < FX_MIN_GAP_SEC) return;
    // The remainder is carried (at most one effects tick per frame), so the cadence is FX_TICK_SEC of world time; what a
    // long frame leaves over drains at most at the damper's 4 Hz.
    fxAccumRef.current = Math.min(fxAccumRef.current - FX_TICK_SEC, FX_TICK_SEC);
    fxSinceRef.current = 0;

    if (GameMethods.damageMob) {
      tickZoneEffects(liveZones.zones, mobsQuery.entities, GameMethods.damageMob);
    }
  });
  return null;
}
