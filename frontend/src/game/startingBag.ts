/** What a new world's player holds: the first fight begins where they wake. */
export const STARTING_BLADE = 'Stone Sword';
/** And what is in their bag. */
export const STARTING_BAG = Object.freeze({
  grass: 32, dirt: 32, stone: 16, wood: 16, glass: 8, sand: 16,
  coal: 8, iron: 4,
  'Health Potion': 2, 'Mana Potion': 1,
});
/** A world whose bag holds more of anything than this is one that somebody played (worldSaves.ts): the blade was once in the bag, or has been put there. */
export const UNPLAYED: Readonly<Record<string, number>> = Object.freeze({ ...STARTING_BAG, [STARTING_BLADE]: 1 });
