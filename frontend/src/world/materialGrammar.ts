// materialGrammar.ts: which painted tile each face of each block shows: a trunk has bark round it and its rings on both ends. A
// tile's number is its block's; those of single faces follow after the last block.
import { BLOCK_ID, type BlockName } from './blockIds.ts';

export const FACE_ROLE = { top: 0, side: 1, bottom: 2 } as const;
type FaceRole = keyof typeof FACE_ROLE;

/** The blocks that wear a photograph on every face (world/groundLook.ts BLOCK_WEARS): nothing is painted for them, and their layers stay blank. */
export type Photographed = Extract<BlockName, 'grass' | 'dirt' | 'stone' | 'sand' | 'snow' | 'cobblestone'>;

/** The tiles painted for one face of one block, in this order. */
export const FACE_VARIANTS = [
  { name: 'wood_side', block: 'wood', role: 'side' },
] as const satisfies readonly { name: string; block: Exclude<BlockName, Photographed>; role: FaceRole }[];
export type FaceVariant = (typeof FACE_VARIANTS)[number]['name'];

/** Texels along a tile's edge. */
export const TILE_TEXELS = 64;

export const BLOCK_LAYER_COUNT = Math.max(...Object.values(BLOCK_ID)) + 1;
export const TEXTURE_LAYER_COUNT = BLOCK_LAYER_COUNT + FACE_VARIANTS.length;
export const variantLayer = (name: FaceVariant) => BLOCK_LAYER_COUNT + FACE_VARIANTS.findIndex((v) => v.name === name);

/** The tile of each face, at block * 3 + role: what the land's vertex stage reads. */
export const faceLayerTable = Uint8Array.from({ length: BLOCK_LAYER_COUNT * 3 }, (_, i) => Math.floor(i / 3));
for (const v of FACE_VARIANTS) faceLayerTable[BLOCK_ID[v.block] * 3 + FACE_ROLE[v.role]] = variantLayer(v.name);
