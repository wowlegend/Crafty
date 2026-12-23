// seaClear.ts — what the pirate sea keeps off itself, asked by the main thread on the world the player is in.
import { climateNoise } from '../world/climate.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import { seaKeepsClear, seaKeepsWhole } from './seaColumn.ts';

/** Whether the sea keeps a place clear of what the world sets down by itself (a shrine). */
export function seaClearHere(x: number, z: number) {
  const noise = climateNoise();
  return seaKeepsClear(noise, Math.floor(x), Math.floor(z), landBeforeMissions(noise));
}

/** Whether no room is buried under a place, because the ground is the sea's. */
export function seaWholeHere(x: number, z: number) {
  const noise = climateNoise();
  return seaKeepsWhole(noise, Math.floor(x), Math.floor(z), landBeforeMissions(noise));
}
