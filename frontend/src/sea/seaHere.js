// seaHere.js — the pirate sea of the world the player is in, for the main thread (sea/pirateSea.js holds the record).
import { climateNoise } from '../world/climate.js';
import { landBeforeMissions } from '../world/heightAt.js';
import { pirateSea } from './pirateSea.js';

/** This world's pirate sea. */
export function seaHere() {
  const noise = climateNoise();
  return pirateSea(noise, landBeforeMissions(noise));
}
