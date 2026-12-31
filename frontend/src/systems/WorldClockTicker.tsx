// WorldClockTicker.tsx — computes the world's freeze scale ONCE per frame, before any consumer reads it
// (game/worldClock.js, review #3 R4.10). Mounted in GameScene inside the Canvas.
import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { putAside, tickWorldClock } from '../game/worldClock.ts';
import { onAway } from '../input/letGo.ts';
import { isTouchDevice } from '../input/touchDevice.ts';

/** Below every consumer's priority. */
const WORLD_CLOCK_PRIORITY = -9999;

export function WorldClockTicker() {
  useFrame(() => tickWorldClock(), WORLD_CLOCK_PRIORITY);
  useEffect(() => {
    const seen = () => tickWorldClock(), back = () => putAside(false);
    document.addEventListener('visibilitychange', seen);
    // With a mouse the lock goes with the focus, and that is a pause already.
    const off = onAway(() => { if (isTouchDevice() && !document.hasFocus()) putAside(true); });
    window.addEventListener('focus', back);
    window.addEventListener('pointerdown', back, true);
    return () => {
      off();
      back();
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('focus', back);
      window.removeEventListener('pointerdown', back, true);
    };
  }, []);
  return null;
}
