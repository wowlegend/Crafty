// verbRouter.ts: what one click does: exactly one verb, by what the aim is at. The nearest target wins and a tie goes to the fight, so a blow at a monster
// never digs the wall behind it and a spell never puts a block there. There are no modes, and the hour of the day has no say.
import type { Verb } from '../store/gameState.ts';

/** What the aim is at (aimContext.ts). */
export interface ClickAim {
  /** A monster is in the cone this swing would hurt, by the very call that hurts it. */
  meleeHit: boolean;
  /** The nearest monster under the sight. They have no colliders, so the build ray goes through them. */
  aimedMobDist: number;
  /** The nearest neighbour before the hand, whom no blow hurts: struck only where nothing to dig or to open is nearer, and a block still goes where it was meant to. */
  folkDist?: number;
  /** How far the build ray got, 8 m at most; Infinity where it met nothing. */
  terrainDist: number;
  /** It met a chest. */
  chestTargeted: boolean;
  /** And something is in it: digging that one would destroy what it holds. */
  chestHasItems: boolean;
  /** A monster is at arm's length or a few steps off in the open (fight/foes.ts fights): a press is a blow, not a dig. */
  fighting?: boolean;
  /** It is at ore that stands out of a wall (world/caves/strike.ts): a blow there is meant for it, whoever is about and whatever shape the hero has. */
  ore?: boolean;
  /** A friend on the shoulders, or a log in hand for the fire: the blow throws them, whatever it is aimed at (fight/hand.ts). */
  loaded?: boolean;
  /** C is held: a right click places a block even at or beyond a monster, under its feet or on the wall behind it, and on a chest. */
  forcePlace: boolean;
  /** A block is in hand (input/inHand.ts): the second button builds with it, and with none it casts. */
  building: boolean;
}

/** The sight's own cone, about as far as a spell flies and far narrower than a swing. */
export const AIM_CONE_RANGE = 24;
export const AIM_CONE_ARC = Math.PI / 8;

/** The hand's own button, which a mouse has no need of: it opens what is aimed at or puts the block in hand there, and never casts. */
export function routeUse({ terrainDist, chestTargeted }: Readonly<ClickAim>): Verb | 'none' {
  if (!(terrainDist < Infinity)) return 'none';
  return chestTargeted ? 'interact' : 'place';
}

// With nothing in sight both distances are Infinity, and the tie is a swing or a cast at the air. The last return of each button is for a distance
// that is not a number: a click must still do something.
export function routeMouseVerb(button: number, ctx: Readonly<ClickAim>): Verb | 'none' {
  const { meleeHit, aimedMobDist, terrainDist, chestTargeted, chestHasItems, folkDist = Infinity, forcePlace, building, fighting, ore, loaded } = ctx;
  if (button === 0) {
    if (meleeHit || loaded) return 'attack';
    if (Math.min(aimedMobDist, folkDist) <= terrainDist) return 'attack'; // through-mob guard; tie -> combat; ALSO the whiff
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
    if (aimedMobDist <= terrainDist) return 'cast';
    if (building && terrainDist < Infinity) return 'place';
    return 'cast';                                    // as above
  }
  return 'none';
}
