// dayPhase.ts: how far on the day is, for whoever shows or warns of it.
import { HALF_CYCLE_UNITS, CYCLE_UNITS } from './dayNight.ts';

/** Whether night is near: the last part of the day half, about 43 seconds. */
export function isDuskApproaching(gameTime: number, isDay: boolean): boolean {
  return isDay && (gameTime % HALF_CYCLE_UNITS) / HALF_CYCLE_UNITS >= 1 - 0.18;
}

/** How far round the whole cycle: 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight. */
export function cycleFraction(gameTime: number): number {
  return (((gameTime % CYCLE_UNITS) + CYCLE_UNITS) % CYCLE_UNITS) / CYCLE_UNITS;
}

/** What the map's dial shows: the sun or the moon on its ring, above the horizon by day and below it by night, and whether dusk is near. */
export function dayPhase(gameTime: number, isDay: boolean) {
  return { isDay, duskApproaching: isDuskApproaching(gameTime, isDay), markerAngleDeg: cycleFraction(gameTime) * 360 - 90 };
}
