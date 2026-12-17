// The authored trees (storybook-voxel V3): which kinds stand in the world, in the order the terrain worker numbers them
// in a chunk's `trees` array (render/treeField.js), and the flora each replaces. scripts/art/build-tree.py builds one
// glTF per kind (render/models/tree-<kind>.glb).
export const TREE_KINDS = Object.freeze(['oak', 'pine', 'snowpine', 'acacia', 'jungle', 'willow', 'bush']);

/** A kind's number in a `trees` array. */
export const TREE_KIND = Object.freeze(Object.fromEntries(TREE_KINDS.map((k, i) => [k, i])));

/** One tree in a `trees` array: world x, the ground y it stands on, world z, its kind's number and a seed in [0, 1). */
export const TREE_STRIDE = 5;
