// The trees of the world: which kinds stand in it, in the order the terrain worker numbers them in a chunk's `trees`
// array (world/treePlanting.js plants them, render/trees draws them).
export const TREE_KINDS = Object.freeze(['oak', 'birch', 'maple', 'pine', 'snowpine', 'jungle', 'acacia', 'willow', 'palm', 'snag', 'sapling', 'great']);

/** A kind's number in a `trees` array. */
export const TREE_KIND = Object.freeze(Object.fromEntries(TREE_KINDS.map((k, i) => [k, i])));

/** One tree in a `trees` array: world x, the ground y it stands on, world z, its kind's number and a seed in [0, 1). */
export const TREE_STRIDE = 5;
