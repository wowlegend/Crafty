// here.ts — the Ember Rift of the world the player is in, for the main thread (site.ts holds the rule).
import { climateNoise } from '../../world/climate.js';
import { landBeforeMissions } from '../../world/heightAt.js';
import type { FloorAt, TopAt } from '../../game/mobFloor.ts';
import { riftCalm, UNDER_Y } from './site.ts';

/** Whether nature keeps off a column: the island's, and the beam's foot. */
export function riftCalmHere(x: number, z: number): boolean {
  const noise = climateNoise();
  return riftCalm(noise, x, z, landBeforeMissions(noise));
}

/** The first ground down from the sky with the island left out: its top is the top of its columns, and whoever comes for somebody
 *  under it has to stand where they are. */
export const landTop = (top: TopAt, floor: FloorAt | null | undefined): TopAt => (x, z) => (floor && riftCalmHere(x, z) ? floor(x, z, UNDER_Y, 0) : top(x, z));
