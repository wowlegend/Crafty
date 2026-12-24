// verbRouter.ts — #72: the mouse VERB ROUTER. One click -> exactly ONE verb. Pure (no
// React/Three/Rapier imports; node-testable). Design-of-record:
// docs/superpowers/specs/2026-06-10-crafty-72-verb-router-design.md — target-priority ladder,
// no lanes, no modes, day/night NEVER routes. The two base-destructive mis-routes (melee->mine,
// cast->place at a live target) are impossible by construction; ties break toward combat.
//
import type { Verb } from '../store/gameState.ts';

/** What the aim is at, built once per click (aimContext.ts). */
export interface ClickAim {
  /** A mob/boss is in the LIVE melee cone (the same call damage uses -> router-says-attack ≡ swing-lands). */
  meleeHit: boolean;
  /** Nearest mob/boss in the narrow aim cone (mobs are COLLIDER-LESS — the Rapier ray passes through them, so this
   *  pure-math distance is the through-mob guard). */
  aimedMobDist: number;
  /** toi of the single 8m build ray (Infinity if no hit). */
  terrainDist: number;
  /** The ray hit resolves to a placed chest. */
  chestTargeted: boolean;
  /** That chest currently stores something — the difference between removing a chest you placed and destroying one with
   *  your things in it. */
  chestHasItems: boolean;
  /** A monster is at arm's length or a few steps off in the open (fight/foes.ts fights): a press is a blow, not a dig. */
  fighting?: boolean;
  /** It is at ore that stands out of a wall (world/caves/strike.ts): a blow there is meant for it, whoever is about and whatever shape the hero has. */
  ore?: boolean;
  /** The player holds the place key (input intent `forcePlace`, C): a right click places on the face the build ray hit
   *  where the ladder would interact with a chest or cast at a mob (QUEUE:Q26/b). Terrain nearer than the mob already
   *  places, so what C adds is a block at or beyond the mob: under its feet, where the mob then stands on it
   *  (game/mobFloor.ts), or on the wall behind it. The deliberate exception to "never place onto a mob": the player asked
   *  for a block there. */
  forcePlace: boolean;
  /** A block is in hand (input/inHand.ts): the second button builds with it, and with none it casts. */
  building: boolean;
}

export const AIM_CONE_RANGE = 24;          // ~spell range; through-mob guard reach
export const AIM_CONE_ARC = Math.PI / 8;   // narrow crosshair cone (vs the wide PI/2 melee arc)

/** The hand's own button, which a mouse has no need of: it opens what is aimed at or puts the block in hand there, and never casts. */
export function routeUse({ terrainDist, chestTargeted }: Readonly<ClickAim>): Verb | 'none' {
  if (!(terrainDist < Infinity)) return 'none';
  return chestTargeted ? 'interact' : 'place';
}

export function routeMouseVerb(button: number, ctx: Readonly<ClickAim>): Verb | 'none' {
  const { meleeHit, aimedMobDist, terrainDist, chestTargeted, chestHasItems, forcePlace, building, fighting, ore } = ctx;
  if (button === 0) {
    if (meleeHit) return 'attack';
    if (aimedMobDist <= terrainDist) return 'attack'; // through-mob guard; tie -> combat; ALSO the whiff
    // A LOADED CHEST IS NOT TERRAIN. `button === 0` had no chest branch, so a left-click on a chest fell
    // straight through to 'mine' — and Terrain.jsx's mine() does not drop the contents, it calls
    // `newChests.delete(targetCoords)`. One misclick permanently destroyed the chest and everything in it.
    // This file's own header says the base-destructive mis-routes are "impossible by construction"; this
    // one was not, and it cost more than a wall.
    //
    // Gated on HAS ITEMS, not on being a chest, so removing an empty chest you placed still works (§5-12).
    // Reached only when the chest is nearer than any mob — the through-mob guard above already returned.
    // In a fight a press is a blow here too: the chest opened its page over the foe who was striking, and a swing takes nothing out of it.
    if (chestTargeted && chestHasItems) return fighting ? 'attack' : 'interact';
    if (terrainDist < Infinity) return fighting && !ore ? 'attack' : 'mine';
    return 'attack';                                 // only a distance gone bad (NaN) comes here: a verb, not a dead click
  }
  if (button === 2) {
    if (forcePlace && terrainDist < Infinity) return 'place';
    if (chestTargeted && terrainDist < aimedMobDist) return 'interact';
    if (aimedMobDist <= terrainDist) return 'cast';   // tie -> combat (never place onto a mob); ALSO whiff
    if (building && terrainDist < Infinity) return 'place';
    return 'cast';                                    // as above
  }
  return 'none';
}
