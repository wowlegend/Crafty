// kickUp.ts: the dust a foot raises: a little at a run where the ground is loose, more the further one has dropped.
import { GameMethods } from '../GameMethods.ts';
import { earthAt } from '../fight/earth.ts';

/** The ground that a running foot lifts. Grass and rock keep still under it. */
const LOOSE: Readonly<Record<string, number>> = { sand: 0.26, snow: 0.24, dirt: 0.18 };

/** A foot comes down at (x, y, z) on `ground` (world/climate.ts footstepTypeAt, or 'wood' on a deck), having dropped `fell` metres. */
export function kickUp(x: number, y: number, z: number, ground: string, fell?: number) {
  const { scatter } = GameMethods;
  if (!scatter || ground === 'wood') return;
  if (fell === undefined) { if (LOOSE[ground]) scatter.dust(x, y, z, earthAt(x, z).dust, LOOSE[ground], 3, 0.3); return; }
  if (fell > 0.35) scatter.dust(x, y, z, earthAt(x, z).dust, Math.min(1, 0.26 + fell * 0.1), Math.round(6 + Math.min(8, fell * 1.5)), 0.4);
}
