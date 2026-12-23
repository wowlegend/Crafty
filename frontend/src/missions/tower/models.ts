// models.ts — the tower's models, built a piece at a time while the player walks up to it, so that no one frame stops for them.
import type { Group } from 'three';
import { buildInside } from './inside.ts';
import { buildOutside } from './outside.ts';
import { buildBars, buildChest, buildDoor, buildGate, buildGlass, buildPlate, buildRails, buildRing, buildStone, buildThorns } from './parts.ts';
import { buildTortoise } from './tortoise.ts';
import { FRONT, GATE, GLASSES, HATCHES } from './plan.ts';

const across = ([a, b]: readonly [number, number]) => b - a;
const bars = (h: 'library' | 'works') => () => buildBars({ width: across(HATCHES[h].x), depth: across(HATCHES[h].z) });
/** In the order they are met: the tower from afar, the rooms, then what moves in them. */
const MAKERS = {
  outside: buildOutside,
  up: () => buildInside('up'),
  down: () => buildInside('down'),
  great: () => buildGlass({ great: true }),
  glasses: () => GLASSES.map(() => buildGlass()),
  plate: buildPlate, thorns: buildThorns, library: bars('library'), works: bars('works'),
  stone: buildStone, rails: buildRails,
  gate: () => buildGate({ width: GATE.width, height: GATE.height }),
  door: () => buildDoor({ width: across(FRONT.x), height: across(FRONT.n) }),
  chest: buildChest, ring: buildRing, tortoise: buildTortoise,
};
type Makers = typeof MAKERS;
export type Models = { [K in keyof Makers]?: ReturnType<Makers[K]> };
const NAMES = Object.keys(MAKERS) as (keyof Makers)[];

const built: Models = {};
let pieces = 0;
export const models = (): Models => built;
/** How many of them there are yet: a scene that has stood fewer has some to stand. */
export const builtSoFar = () => pieces;
/** Build the next piece there is not yet, up to `last` in the order above. False when there is none. */
export function buildNext(last: keyof Makers = 'tortoise'): boolean {
  const name = NAMES.slice(0, NAMES.indexOf(last) + 1).find((k) => !built[k]);
  if (!name) return false;
  (built as Record<string, unknown>)[name] = MAKERS[name]();
  pieces++;
  return true;
}
/** Every part's own group, for the scene to stand in its place. */
export const groupOf = (part: { group: Group } | Group): Group => ('group' in part ? part.group : part);
