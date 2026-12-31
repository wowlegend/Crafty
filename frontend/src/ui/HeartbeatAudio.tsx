import { useEffect, useRef } from 'react';
import { useGameSounds } from '../audio/SoundManager.jsx';
import { heartbeatPeriod } from '../game/lowHealth.js';
import { useDanger } from './useDanger.ts';

/** A heartbeat while health is low, faster as it falls. By steps, so that not every point starts it over. */
export default function HeartbeatAudio() {
  const intensity = useDanger();
  const { playHeartbeat } = useGameSounds();
  // useGameSounds returns a fresh object each render, so playHeartbeat's identity churns every render.
  // Read it through a ref so the interval effect can depend on [bucket] ALONE (re-arm only on a real
  // danger-bucket change, the quantization's intent) instead of restarting on every HP tick.
  const playRef = useRef(playHeartbeat);
  playRef.current = playHeartbeat;
  const bucket = intensity > 0 ? Math.ceil(intensity * 4) : 0; // 0..4

  useEffect(() => {
    if (bucket <= 0) return undefined;
    const period = heartbeatPeriod(bucket / 4); // representative intensity for this bucket
    playRef.current?.(); // an immediate beat on entering / escalating danger
    const id = setInterval(() => playRef.current?.(), period * 1000);
    return () => clearInterval(id);
  }, [bucket]);

  return null;
}
