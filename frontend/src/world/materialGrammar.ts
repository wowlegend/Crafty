// materialGrammar.js — which texture layer each face of each block shows: a block's top, its sides and its
// underside can read different tiles (bark on a trunk's sides).
//
// The land's vertex stage derives a face's role from its normal and reads the layer from faceLayerTable. Nothing is baked into the mesh. colors.b is 0
// on a block face and 1 on smooth ground (world/smoothSurface.js); a block-light level, when the lantern's light field
// writes one, needs a channel of its own or an encoding that keeps that mark.
//
// Layer index == block code for ids 0..BLOCK_LAYER_COUNT - 1; the face variants sit above the id space, so a new
// block id moves them up by one with no edit here.
import { BLOCK_ID, type BlockName, type VoxelName } from './blockIds.ts';

export const FACE_ROLE = { top: 0, side: 1, bottom: 2 } as const;
export type FaceRole = keyof typeof FACE_ROLE;
type RoleNumber = (typeof FACE_ROLE)[FaceRole];

/** The blocks that wear a photograph on every face (world/groundLook.ts BLOCK_WEARS): nothing is painted for them, and their layers stay blank. */
export const PHOTOGRAPHED = ['grass', 'dirt', 'stone', 'sand', 'snow', 'cobblestone'] as const satisfies readonly BlockName[];
export type Photographed = (typeof PHOTOGRAPHED)[number];

/** Layers painted for one role of one block, above the block-id space, in this order. */
export const FACE_VARIANTS = [
  { name: 'wood_side', block: 'wood', role: 'side' },
] as const satisfies readonly { name: string; block: Exclude<BlockName, Photographed>; role: FaceRole }[];
export type FaceVariant = (typeof FACE_VARIANTS)[number]['name'];

/** Texels along a block tile's edge (world/proceduralTextures.js). Painted surfaces need enough texels for a soft
 *  edge and a brush stroke to read at arm's length under linear magnification. */
export const TILE_TEXELS = 64;

/** The grammar for an id space: its layer counts and the face table, indexed block * 3 + role. Throws on a block the
 *  grammar names that the id space lacks: a typed array drops a write at a NaN index without a word. */
export function buildGrammar(blockIds: Readonly<Record<VoxelName, number>>) {
  const BLOCK_LAYER_COUNT = Math.max(...Object.values(blockIds)) + 1;
  const TEXTURE_LAYER_COUNT = BLOCK_LAYER_COUNT + FACE_VARIANTS.length;
  const idOf = (name: BlockName) => {
    const id = blockIds[name];
    if (!Number.isInteger(id) || id < 0) throw new Error(`materialGrammar: the id space has no block "${name}"`);
    return id;
  };
  const variantLayer = (name: FaceVariant) => {
    const i = FACE_VARIANTS.findIndex((v) => v.name === name);
    if (i < 0) throw new Error(`materialGrammar: no face variant "${name}"`);
    return BLOCK_LAYER_COUNT + i;
  };
  const faceLayerTable = new Uint8Array(BLOCK_LAYER_COUNT * 3);
  for (let b = 0; b < BLOCK_LAYER_COUNT; b++) faceLayerTable.fill(b, b * 3, b * 3 + 3);
  for (const v of FACE_VARIANTS) faceLayerTable[idOf(v.block) * 3 + FACE_ROLE[v.role]] = variantLayer(v.name);
  const faceLayer = (block: number, role: RoleNumber) => faceLayerTable[block * 3 + role];
  return { BLOCK_LAYER_COUNT, TEXTURE_LAYER_COUNT, variantLayer, faceLayer, faceLayerTable };
}

export const { BLOCK_LAYER_COUNT, TEXTURE_LAYER_COUNT, variantLayer, faceLayer, faceLayerTable } = buildGrammar(BLOCK_ID);
