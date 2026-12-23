// seaHere.js — the pirate sea of the world the player is in, for the main thread (sea/pirateSea.js holds the record).
import { climateNoise } from '../world/climate.js';
import { landBeforeMissions } from '../world/heightAt.js';
import { pirateSea } from './pirateSea.js';
import { onOpenSea } from './seaColumn.js';
import { SLEEPER_R } from './seaLand.ts';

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

/** Whether (x, z) is on the giant's island: nothing lives there but it. */
export function onGiantsIsle(x, z) {
  const isle = seaHere().islands.find((i) => i.id === 'sleeper');
  return !!isle && Math.hypot(x - isle.x, z - isle.z) < SLEEPER_R;
}
