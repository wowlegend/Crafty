// caps.ts: the mushrooms of the swamps, as tall as houses and as low as stools, by the shape each is grown in (render/trees/capTrees.ts) and stood on
// (travel/springs.ts). Trees to everything else: planted, felled and seen from afar like one (world/treePlanting.ts). Pure.
import { drawOf, treeScale } from './treeCut.ts';

/** How high its crown lies over the ground, how far its rim reaches, and how far down from the crown that hangs, metres at scale 1. */
export interface Cap { top: number; wide: number; deep: number }
export const CAPS: Readonly<Record<'bigcap' | 'stool', readonly Cap[]>> = {
  bigcap: [{ top: 7.4, wide: 3.5, deep: 2.1 }, { top: 10.6, wide: 2.9, deep: 3 }, { top: 5, wide: 3.9, deep: 1.2 }],
  stool: [{ top: 1.05, wide: 1.55, deep: 0.55 }, { top: 1.5, wide: 1.2, deep: 0.75 }],
};
/** A cap as grown, `shape` which of its kind's it is: that follows from its seed, as every tree's does (render/trees/forest.ts). */
export function capOf(kind: 'bigcap' | 'stool', seed: number) {
  const all = CAPS[kind], shape = Math.floor(drawOf(seed, 5) * all.length), { top, wide, deep } = all[shape]!, scale = treeScale(kind, seed);
  return { shape, top: top * scale, wide: wide * scale, deep: deep * scale };
}
