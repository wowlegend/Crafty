// seaHere.js — the pirate sea of the world the player is in, for the main thread (sea/pirateSea.js holds the record).
import { climateNoise } from '../world/climate.js';
import { landBeforeMissions } from '../world/heightAt.js';
import { pirateSea } from './pirateSea.js';
import { onOpenSea } from './seaColumn.js';

const COVE_CALM_M = 70;

/** This world's pirate sea. */
export function seaHere() {
  const noise = climateNoise();
  return pirateSea(noise, landBeforeMissions(noise));
}

/** Whether (x, z) is the pirate sea's own ground, water, island or cove: what fights there is put there by the story. */
export function seaCalm(x, z) {
  const noise = climateNoise(), landAt = landBeforeMissions(noise);
  if (onOpenSea(noise, x, z, landAt)) return true;
  const { cove } = pirateSea(noise, landAt);
  return Math.hypot(x - cove.x, z - cove.z) < COVE_CALM_M;
}
