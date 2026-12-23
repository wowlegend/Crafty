// solids.ts — what of the tower stops a body besides its stone: the slanted walls, the furniture, the glasses, the hill in the
// sky, and the bars, gate and door while they are shut. Boxes in the tower's own frame (plan.ts); the scene stands them in both
// copies, and the play test makes the same ones.
import { insideSolids } from './inside.ts';
import { outsideSolids } from './outside.ts';
import type { Solid } from './shapes.ts';
import { DOOR_Z, FRONT, GATE, GLASSES, GLASS_H, GREAT_GLASS, HATCHES, ROOMS, STONE_SIZE, stoneAt, type Copy } from './plan.ts';
import type { TowerStory } from './rules.ts';

const glasses: Solid[] = [
  { half: [0.62, (ROOMS.attic.n[1] - ROOMS.attic.n[0]) / 2, 0.62], at: [GREAT_GLASS.x, GREAT_GLASS.n, GREAT_GLASS.z] },
  ...GLASSES.map((g): Solid => ({ half: [0.36, GLASS_H / 2, 0.36], at: [g.x, g.n + (g.up * GLASS_H) / 2, g.z] })),
];
/** What always stands in a copy. */
export const STANDING: Readonly<Record<Copy, readonly Solid[]>> = {
  up: [...insideSolids, ...glasses, ...outsideSolids],
  down: [...insideSolids, ...glasses],
};
const middle = ([a, b]: readonly [number, number]) => (a + b) / 2, half = ([a, b]: readonly [number, number]) => (b - a) / 2;
const barsAcross = (h: 'library' | 'works'): Solid => ({ half: [half(HATCHES[h].x), 0.16, half(HATCHES[h].z)], at: [middle(HATCHES[h].x), middle(HATCHES[h].n), middle(HATCHES[h].z)] });

/** What moves, by name: [it stands now, its box]. */
export function movingSolids(story: TowerStory, copy: Copy, shut: (h: 'library' | 'works') => boolean): Record<string, readonly [boolean, Solid]> {
  const s = stoneAt(story.stone, copy);
  return {
    library: [shut('library'), barsAcross('library')],
    works: [shut('works'), barsAcross('works')],
    gate: [!story.keeper, { half: [GATE.width / 2, GATE.height / 2, 0.25], at: [GATE.x, GATE.height / 2, GATE.z] }],
    door: [!story.done, { half: [half(FRONT.x), half(FRONT.n), 0.2], at: [middle(FRONT.x), middle(FRONT.n), DOOR_Z] }],
    stone: [true, { half: [STONE_SIZE / 2 - 0.05, STONE_SIZE / 2, STONE_SIZE / 2 - 0.05], at: [s.x, s.n, s.z] }],
  };
}
