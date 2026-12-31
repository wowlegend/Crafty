// villageCheer.ts: the village cheers whoever dances among them (dance/DanceFloor.tsx), and whoever held the night: as the siege breaks those at their posts do, and at dawn everybody. They turn to
// the hero, and nobody cheers in step.
import { EVENTS, on } from '../game/eventBus.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';

const BROKEN_MS = 9000, DAWN_MS = 15000;
/** Between two cheers of one and the same: every other of them a little slower. */
const EACH_MS = [3900, 4300, 4700], LATE_MS = 260;

let from = -Infinity, until = -Infinity;
/** They cheer for so long. */
export function cheer(ms: number): void {
  const now = worldNow();
  if (now > until) from = now;
  until = Math.max(until, now + ms);
}

/** When the `i`th of them began the cheer they are at, on the world's clock, ms; null when there is nothing to cheer. */
export function cheering(i: number): number | null {
  const now = worldNow(), began = from + LATE_MS * (1 + (i * 7) % 5);
  if (now > until || now < began) return null;
  const each = EACH_MS[i % EACH_MS.length];
  return began + each * Math.floor((now - began) / each);
}

/** Has them hear of it. Returns the stop. */
export function hearVictories(): () => void {
  const offs = [
    on(EVENTS.siegeBroken, () => cheer(BROKEN_MS)),
    // A night the fire did not live through is nothing to cheer.
    on(EVENTS.dawn, () => { const s = useGameStore.getState(); if (s.isAlive && s.hearthLit && s.hearthFlame > 0) cheer(DAWN_MS); }),
  ];
  return () => { for (const stop of offs) stop(); };
}
