// woundDragon.js: takes `by` off the dragon's health, plate by plate: no one blow goes through more than one (game/greatOnes.ts), so a test that wants it
// half dead strikes as often as a player must, with the moment between the blows gone by and its balance back.
import { bossCombat, bossHide } from '../../src/game/bossCombat.ts';
import { bossTierStats } from '../../src/game/bossTier.ts';
import { PLATES } from '../../src/game/greatOnes.ts';

export function woundDragon(damageBoss, by, { tier = 0, hide = bossHide(1) } = {}) {
  const plate = bossTierStats(tier).health / PLATES * 0.999;
  for (let left = by; left > 0.005; left -= plate) { bossCombat.took = bossCombat.strain = 0; damageBoss(Math.min(left, plate) * hide); }
}
