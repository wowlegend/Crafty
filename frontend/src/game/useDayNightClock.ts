import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';
import { getInput } from '../input/inputState';
import { isCaptureMode } from '../devtest/captureMode';
import { clockStep, shouldAdvanceClock } from './dayNight';
import { isWorldFrozenNow } from './worldClock.ts';
import { inSession, leadsWorld } from '../net/role.ts';
import { GameMethods } from '../GameMethods';

// useDayNightClock -- the React wiring that makes `gameTime` advance over real time
// so the day/night cycle actually runs. GAME-LOOP ISOLATION (CRITICAL): this is a
// COARSE setInterval (1000 ms), NOT useFrame -- 1 tick/s is rare-change, so a single
// zustand set() per second is safe; a per-frame set() would be a render storm.
//
// PAUSE GATES (advance ONLY when ALL true; otherwise the tick early-returns and the
// interval keeps running cheaply):
//   - isWorldBuilt        -- the world is loaded (no ticking on the menu/loading)
//   - getInput().active   -- input is live; opening any panel exits pointer-lock ->
//                            active=false, so time pauses in menus + at click-to-play
//                            (coherent reuse of the M2d active SoT, player-friendly)
//   - isAlive !== false   -- not dead (treat undefined as alive)
//   - !isCaptureMode()    -- the visual-regression bridge pins lighting via
//                            setTimeOfDay; the ticker must NOT fight it (determinism)
//   - the page is shown   -- a hidden page has no clock (dayNight.js shouldAdvanceClock says why)
export function useDayNightClock({ isWorldBuilt, isAlive }: { isWorldBuilt?: boolean; isAlive?: boolean } = {}) {
  useEffect(() => {
    let last: number | null = null;
    const id = setInterval(() => {
      // A tick covers the time since the one before it: a machine that ticks late keeps the same day.
      const now = performance.now(), seconds = last === null ? 1 : Math.min((now - last) / 1000, 5);
      last = null; // until this one counts
      // getInput().active + isCaptureMode() are read LIVE each tick; isWorldBuilt + isAlive
      // are captured per-effect and refresh via the dep array (both rare-change -> correct).
      // The pause-gate decision is the pure shouldAdvanceClock (exhaustively unit-tested).
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      // With friends in it the world goes on whatever the host is doing, and a guest's clock is the host's (net/worldSync.js).
      if (!leadsWorld()) return;
      if (!inSession() && !shouldAdvanceClock({ isWorldBuilt, active: getInput().active, isAlive, captureMode: isCaptureMode(), hidden })) return;
      if (GameMethods.mission?.holdsDay()) return; // the day waits for whoever is inside a mission (missions/missions.js)
      if (isWorldFrozenNow()) return; // a hitstop holds the sky with the rest of the world
      const step = clockStep(useGameStore.getState(), seconds); // the dawn rush's 60 units after the captain falls (W3-A N6a)
      last = now;
      useGameStore.getState().setGameTime((t) => t + step);
    }, 1000);
    return () => clearInterval(id);
  }, [isWorldBuilt, isAlive]);
}
