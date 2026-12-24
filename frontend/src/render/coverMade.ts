// coverMade.ts: the models of the flowers, bushes and stones (coverModels.ts) as the card takes them, for the worker that makes them (ahead/makers.ts).
import type { CoverName } from '../world/coverKinds.ts';
import { LEAFY_KINDS, coverModel, leafyModel, type CoverModel } from './coverModels.ts';

/** What the card takes of a model: so many numbers a corner (CoverProps.tsx names them), the last of them its kind's own. */
export const CORNER = 18;
export interface CoverPiece { points: Float32Array<ArrayBuffer>; index: Uint16Array<ArrayBuffer> }
function piece(kind: number, { position, normal, color, fx, leaf, index }: CoverModel['near']): CoverPiece {
  const n = position.length / 3, points = new Float32Array(n * CORNER);
  for (let i = 0; i < n; i++) {
    const o = i * CORNER;
    for (let c = 0; c < 3; c++) { points[o + c] = position[i * 3 + c]; points[o + 3 + c] = normal[i * 3 + c]; points[o + 14 + c] = leaf[i * 3 + c]; }
    for (let c = 0; c < 4; c++) { points[o + 6 + c] = color[i * 4 + c]; points[o + 10 + c] = fx[i * 4 + c]; }
    points[o + 17] = kind;
  }
  return { points, index };
}
/** Every kind's two pieces, in the order of `names`, and those of the leafy ones without the twigs that wear leaves. */
export interface CoverMade { kinds: { near: CoverPiece; far: CoverPiece }[]; leafy: { kind: number; name: CoverName; near: CoverPiece; twigs: Uint32Array<ArrayBuffer> }[] }
export const coverMade = (names: readonly CoverName[]): CoverMade => ({
  kinds: names.map((name, k) => { const { near, far } = coverModel(name); return { near: piece(k, near), far: piece(k, far) }; }),
  leafy: LEAFY_KINDS.map((name) => { const { near, twigs } = leafyModel(name), kind = names.indexOf(name); return { kind, name, near: piece(kind, near), twigs }; }),
});
