// seaClear.ts: what the pirate sea, and a hillside of fields, keep off themselves, asked by the main thread on the world the player is in.
import { climateNoise } from '../world/climate.ts';
import { fieldsAbout, landBeforeMissions } from '../world/heightAt.ts';
import { seaKeepsClear, seaKeepsWhole } from './seaColumn.ts';

/** Whether a place is kept clear of what the world sets down by itself (a shrine): the sea's, and the terraced fields (world/terraces.ts). */
export function seaClearHere(x: number, z: number) {
  const noise = climateNoise();
  return seaKeepsClear(noise, Math.floor(x), Math.floor(z), landBeforeMissions(noise)) || fieldsAbout(noise, x, z) !== null;
}

/** Whether no room is buried under a place, because the ground is the sea's. */
export function seaWholeHere(x: number, z: number) {
  const noise = climateNoise();
  return seaKeepsWhole(noise, Math.floor(x), Math.floor(z), landBeforeMissions(noise));
}
