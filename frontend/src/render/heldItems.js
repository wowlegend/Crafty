// What the player can hold, by the name the bag gives it: the one table a new weapon joins. Each file comes from
// scripts/art/sculpt/cast at its size in the hand, gripped at its origin with the shaft along +Y, so the same model
// sits in the first-person fist and in a third-person hand.
import stoneUrl from './models/sword-stone.glb?url';
import ironUrl from './models/sword-iron.glb?url';
import diamondUrl from './models/sword-diamond.glb?url';
import wandUrl from './models/wand.glb?url';

/**
 * model: the GLB; trail: the colour a swing leaves behind; edge: the height of the blade's foot and of its point, in
 * metres above the grip, which is where that trail runs from and to.
 */
const blade = (model, trail, edge) => Object.freeze({ model, trail, edge: Object.freeze(edge) });
export const BLADES = Object.freeze({
  'Stone Sword': blade(stoneUrl, '#A8B0B8', [0.12, 0.78]),
  'Iron Sword': blade(ironUrl, '#80D0FF', [0.12, 0.78]),
  'Diamond Sword': blade(diamondUrl, '#00FFFF', [0.12, 0.8]),
});

/** The blade a weapon's name stands for (a plain 'sword' is the iron one), or null for a hand with a wand in it. */
export const heldBlade = (weapon) => BLADES[weapon] || (weapon === 'sword' ? BLADES['Iron Sword'] : null);

/** The wand's file, and where its gem sits above the grip. */
export const WAND = Object.freeze({ model: wandUrl, gem: Object.freeze([0, 0.42, 0]), gemRadius: 0.034 });
