// cutSiege.ts: what a save keeps of a night's siege, so that one cut off by a reload goes on after it: which night, the wave it stood at,
// what is left of the Hearth's flame, whether its captain has fallen, and who of it has, for whoever has fallen has paid. The rest is the seed's and the night's (night/siegeDirector.ts planNight).
import type { Siege } from '../store/gameState.ts';
import { isBloodNight } from './bloodMoon.ts';

/** What a save keeps of `siege`, and of the fire it burns down. */
export const keptSiege = (siege: Siege | null | undefined, flame = 1) => (siege ? { night: siege.night, wave: siege.wave, felled: siege.felled, flame, ...(siege.broken && { won: true }) } : undefined);

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 10000;

/** The Hearth's flame as that save has it: a reload was the cheapest way to light it again. Whole where the save does not say. */
export const keptFlame = (saved: unknown): number => { const { flame } = (saved ?? {}) as { flame?: unknown }; return typeof flame === 'number' && [0, 0.25, 0.5, 0.75].includes(flame) ? flame : 1; };

/** The siege a save comes back with, for its director to take up (night/siegeRun.ts), or won, for the sun to rise on (store/load.ts); null by day,
 *  and for one of another night. */
export function liveSiege(saved: unknown, { isDay, nightCount, worldSeed }: { isDay: boolean; nightCount: number; worldSeed: number }): Siege | null {
  const was = (saved ?? {}) as { [K in keyof Siege]?: unknown } & { won?: unknown };
  if (isDay || was.night !== nightCount || !isCount(was.wave)) return null;
  const felled = Array.isArray(was.felled) ? [...new Set(was.felled.filter(isCount))] : [];
  return {
    night: nightCount, wave: was.wave, felled, ...(was.won === true ? { broken: true } : { cut: true }), blood: isBloodNight(worldSeed, nightCount), placing: true,
    theme: '', waves: was.wave, alive: 0, bearings: [], halfAngles: [], members: [], captainId: null,
  };
}
