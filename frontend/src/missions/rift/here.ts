// here.ts — the Ember Rift of the world the player is in, for the main thread (site.ts holds the rule).
import { climateNoise } from '../../world/climate.ts';
import { landBeforeMissions } from '../../world/heightAt.ts';
import { riftCalm } from './site.ts';

/** Whether nature keeps off a column: the island's, and the beam's foot. */
export function riftCalmHere(x: number, z: number): boolean {
  const noise = climateNoise();
  return riftCalm(noise, x, z, landBeforeMissions(noise));
}
