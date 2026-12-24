// materialGrammar.ts: which painted tile each face of each block shows: a trunk has bark round it, a turf block a lip of
// grass over dirt at its sides. A tile's number is its block's; those of single faces follow after the last block.
import { BLOCK_ID, type BlockName } from './blockIds.ts';

export const FACE_ROLE = { top: 0, side: 1, bottom: 2 } as const;
type FaceRole = keyof typeof FACE_ROLE;

/** The tiles painted for one face of one block, in this order. */
export const FACE_VARIANTS = [
  { name: 'grass_side', block: 'grass', role: 'side' },
  { name: 'snow_side', block: 'snow', role: 'side' },
  { name: 'wood_side', block: 'wood', role: 'side' },
] as const satisfies readonly { name: string; block: BlockName; role: FaceRole }[];
export type FaceVariant = (typeof FACE_VARIANTS)[number]['name'];

/** Faces that show another block's tile: turf and snow lie on dirt and stone. */
const FACE_REMAPS: readonly { block: BlockName; role: FaceRole; to: BlockName }[] = [
  { block: 'grass', role: 'bottom', to: 'dirt' },
  { block: 'snow', role: 'bottom', to: 'stone' },
];

/** Texels along a tile's edge. */
export const TILE_TEXELS = 64;

/** The rows at the top of a side's tile that are always its lip (turf, snow): about a fifth of the block, to be seen at 8 m. */
export const LIP_TEXELS = 12;

export const BLOCK_LAYER_COUNT = Math.max(...Object.values(BLOCK_ID)) + 1;
export const TEXTURE_LAYER_COUNT = BLOCK_LAYER_COUNT + FACE_VARIANTS.length;
export const variantLayer = (name: FaceVariant) => BLOCK_LAYER_COUNT + FACE_VARIANTS.findIndex((v) => v.name === name);

/** The tile of each face, at block * 3 + role: what the land's vertex stage reads. */
export const faceLayerTable = Uint8Array.from({ length: BLOCK_LAYER_COUNT * 3 }, (_, i) => Math.floor(i / 3));
for (const m of FACE_REMAPS) faceLayerTable[BLOCK_ID[m.block] * 3 + FACE_ROLE[m.role]] = BLOCK_ID[m.to];
for (const v of FACE_VARIANTS) faceLayerTable[BLOCK_ID[v.block] * 3 + FACE_ROLE[v.role]] = variantLayer(v.name);
