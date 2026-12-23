// seaHere.js — the main thread's questions of the pirate sea, on the world the player is in (sea/pirateSea.js holds the rules).
import { climateNoise } from '../world/climate.js';
import { landBeforeMissions } from '../world/heightAt.js';
import { pirateSea, seaKeepsClear, seaKeepsWhole } from './pirateSea.js';

/** This world's pirate sea. */
export function seaHere() {
  const noise = climateNoise();
  return pirateSea(noise, landBeforeMissions(noise));
}

/** Whether the sea keeps a place clear of what the world sets down by itself (a shrine), and of a room under it. */
export function seaClearHere(x, z) {
  const noise = climateNoise();
  return seaKeepsClear(noise, Math.floor(x), Math.floor(z), landBeforeMissions(noise));
}
export function seaWholeHere(x, z) {
  const noise = climateNoise();
  return seaKeepsWhole(noise, Math.floor(x), Math.floor(z), landBeforeMissions(noise));
}
