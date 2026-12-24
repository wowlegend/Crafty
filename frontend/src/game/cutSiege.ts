// cutSiege.ts: what a save keeps of a night's siege, so that one cut off by a reload goes on after it: which night, the wave it stood at,
// and who of it has fallen, for whoever has fallen has paid. The rest is the seed's and the night's (night/siegeDirector.ts planNight).
import type { Siege } from '../store/gameState.ts';
import { isBloodNight } from './bloodMoon.ts';

/** What a save keeps of `siege`: nothing of one whose captain fell, for that night is won. */
export const keptSiege = (siege: Siege | null | undefined) => (siege && !siege.broken ? { night: siege.night, wave: siege.wave, felled: siege.felled } : undefined);

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 10000;

/** The siege a save comes back with, for its director to take up (night/siegeRun.ts); null by day, and for one of another night. */
export function liveSiege(saved: unknown, { isDay, nightCount, worldSeed }: { isDay: boolean; nightCount: number; worldSeed: number }): Siege | null {
  const was = (saved ?? {}) as { [K in keyof Siege]?: unknown };
  if (isDay || was.night !== nightCount || !isCount(was.wave)) return null;
  const felled = Array.isArray(was.felled) ? [...new Set(was.felled.filter(isCount))] : [];
  return {
    night: nightCount, wave: was.wave, felled, cut: true, blood: isBloodNight(worldSeed, nightCount), placing: true,
    theme: '', waves: was.wave, alive: 0, bearings: [], halfAngles: [], members: [], captainId: null,
  };
}
