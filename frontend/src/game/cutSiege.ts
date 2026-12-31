// cutSiege.ts: what a save keeps of a night's siege, so that one cut off by a reload goes on after it: which night, the wave it stood at,
// and who of it has fallen, for whoever has fallen has paid. The rest is the seed's and the night's (night/siegeDirector.ts planNight).
import type { Siege } from '../store/gameState.ts';
import { isBloodNight } from './bloodMoon.ts';

/** What a save keeps of `siege`: of one whose captain fell only that, for the night is won and the sun on its way; or that it waits for a light. */
export const keptSiege = (siege: Siege | null | undefined) => (!siege ? undefined : siege.broken ? { night: siege.night, broken: true, ...(siege.dark && { dark: true }) } : { night: siege.night, wave: siege.wave, felled: siege.felled });

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 10000;

/** Whether the saved siege was won in the night the save is of, so that the sun goes on rising. */
export const wonTonight = (saved: unknown, { isDay, nightCount }: { isDay: boolean; nightCount: number }) => { const was = (saved ?? {}) as { night?: unknown; broken?: unknown; dark?: unknown }; return !isDay && was.broken === true && was.dark !== true && was.night === nightCount; };

/** The siege a save comes back with, for its director to take up (night/siegeRun.ts); null by day, and for one of another night. */
export function liveSiege(saved: unknown, { isDay, nightCount, worldSeed }: { isDay: boolean; nightCount: number; worldSeed: number }): Siege | null {
  const was = (saved ?? {}) as { [K in keyof Siege]?: unknown }, dark = was.broken === true && was.dark === true, wave = dark ? 0 : was.wave;
  if (isDay || was.night !== nightCount || !isCount(wave)) return null;
  const felled = Array.isArray(was.felled) ? [...new Set(was.felled.filter(isCount))] : [];
  return {
    night: nightCount, wave, felled, ...(dark ? { broken: true, dark } : { cut: true }), blood: isBloodNight(worldSeed, nightCount), placing: true,
    theme: '', waves: wave, alive: 0, bearings: [], halfAngles: [], members: [], captainId: null,
  };
}
