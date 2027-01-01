// idle.ts: what the talk key does for its own sake, when nothing that matters is meant by it: a hand on a pet, a word with the family, a seat on a creature's
// back. In a fight the screen offers none of it, for "Stroke the cat" stood between a player and the lord of the night; nor to who stands at the Hearth by day and
// looks into it, for they mean the fire.
import { useGameStore } from '../store/useGameStore.tsx';
import { inTrouble } from '../store/words.ts';
import { me } from '../net/players.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { touchPet, petOffer } from '../pets/petBrain.ts';
import { climbOffer, climbOn } from '../pets/creatureRide.ts';
import { callFromHome, homeOffer } from '../pets/homeCreatures.ts';
import { littleOffer, strokeLittle } from '../pets/littleOnes.ts';
import { catOffer, strokeCat } from '../pets/villageAnimals.ts';
import { familyOffer, talkToFamily } from '../pets/villageFamily.ts';
import type { Line } from '../i18n/i18n.ts';

const BY_FIRE_M = 3.2, AHEAD = 0.72;
/** Whether the lit fire is before them and in reach. */
function facesFire(): boolean {
  const s = useGameStore.getState(), p = me(), dx = HEARTH_BRAZIER.x - p.x, dz = HEARTH_BRAZIER.z - p.z, d = Math.hypot(dx, dz), m = s.gameCamera?.matrixWorld?.elements;
  if (d > BY_FIRE_M || !m || !s.isDay || s.hearthLit !== true || !(s.hearthFlame > 0) || Math.abs(p.y - HEARTH_Y) > 3) return false;
  return (-dx * m[8] - dz * m[10]) / (d * (Math.hypot(m[8], m[10]) || 1)) > AHEAD;
}
/** In a fight one may still be lifted onto a creature's back: that is a way out of it. */
export const idle = {
  offer: (): Line | null => (facesFire() ? null : inTrouble() ? climbOffer() : petOffer() ?? littleOffer() ?? catOffer() ?? homeOffer() ?? familyOffer() ?? climbOffer()),
  use: (): boolean => (facesFire() ? false : inTrouble() ? climbOn() : touchPet() || strokeLittle() || strokeCat() || callFromHome() || talkToFamily() || climbOn()),
};
