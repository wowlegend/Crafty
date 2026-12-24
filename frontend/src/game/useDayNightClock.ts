import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore';
import { getInput } from '../input/inputState';
import { clockStep, shouldAdvanceClock } from './dayNight';
import { isWorldFrozenNow } from './worldClock.ts';
import { inSession, leadsWorld } from '../net/role.ts';
import { GameMethods } from '../GameMethods';

/** The day goes on, once a second and not every frame: it is a write to the store. It stands while the world is not built, nobody is at the controls (a
 *  panel is open), the player is dead or the page is hidden. */
export function useDayNightClock({ isWorldBuilt, isAlive }: { isWorldBuilt?: boolean; isAlive?: boolean } = {}) {
  useEffect(() => {
    let last: number | null = null;
    const id = setInterval(() => {
      // A tick covers the time since the one before it: a machine that ticks late keeps the same day.
      const now = performance.now(), seconds = last === null ? 1 : Math.min((now - last) / 1000, 5);
      last = null; // until this one counts
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      // With friends in it the world goes on whatever the host does, and a guest's clock is the host's (net/worldSync.ts).
      if (!leadsWorld()) return;
      if (!inSession() && !shouldAdvanceClock({ isWorldBuilt, active: getInput().active, isAlive, hidden })) return;
      if (GameMethods.mission?.holdsDay()) return; // the day waits for whoever is inside a mission (missions/missions.js)
      if (GameMethods.lords?.holdsDawn()) return; // no dawn while its lord still stands (night/lords/run.ts)
      if (isWorldFrozenNow()) return; // a hitstop holds the sky with the rest of the world
      const step = clockStep(useGameStore.getState(), seconds);
      last = now;
      useGameStore.getState().setGameTime((t) => t + step);
    }, 1000);
    return () => clearInterval(id);
  }, [isWorldBuilt, isAlive]);
}
