// kickUp.ts: the dust a foot raises: a little at a run where the ground is loose, more the further one has dropped.
import { GameMethods } from '../GameMethods.ts';
import { earthAt } from '../fight/earth.ts';

/** The ground that a running foot lifts. Grass and rock keep still under it. */
const LOOSE: Readonly<Record<string, number>> = { sand: 0.26, snow: 0.24, dirt: 0.18 };

/** A foot comes down at (x, y, z) on `ground` (world/climate.ts footstepTypeAt, or 'wood' on a deck), at `speed` metres a second where one lands. */
export function kickUp(x: number, y: number, z: number, ground: string, speed?: number) {
  const { scatter } = GameMethods;
  if (!scatter || ground === 'wood') return;
  if (speed === undefined) { if (LOOSE[ground]) scatter.dust(x, y, z, earthAt(x, z, y).dust, LOOSE[ground], 3, 0.3); return; }
  if (speed > 3) scatter.dust(x, y, z, earthAt(x, z, y).dust, Math.min(1, 0.12 + speed * 0.035), Math.round(5 + Math.min(9, speed * 0.4)), 0.4);
}
