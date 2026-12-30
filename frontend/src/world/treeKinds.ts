// The trees of the world: which kinds stand in it, in the order the terrain worker numbers them in a chunk's `trees`
// array (world/treePlanting.ts plants them, render/trees draws them). The last two are never planted: they stand where the
// world was broken (missions/mend), bare until the place is mended and in coral leaf after.
export const TREE_KINDS = ['oak', 'birch', 'maple', 'pine', 'snowpine', 'jungle', 'acacia', 'willow', 'palm', 'snag', 'sapling', 'bigcap', 'stool', 'great', 'coral', 'coralbare'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];
export type PlantedKind = Exclude<TreeKind, `coral${string}`>;

/** The kinds the land grows by itself. */
export const PLANTED_KINDS: readonly PlantedKind[] = TREE_KINDS.filter((k): k is PlantedKind => !k.startsWith('coral'));

/** A kind's number in a `trees` array. */
export const TREE_KIND = Object.fromEntries(TREE_KINDS.map((k, i) => [k, i])) as Readonly<Record<TreeKind, number>>;

/** One tree in a `trees` array: world x, the ground y it stands on, world z, its kind's number and a seed in [0, 1). */
export const TREE_STRIDE = 5;
