// owl.ts: what the stone owl knows, pure. By day it sleeps. From dusk its eyes open and a beam of gold falls from them on
// something small in the grass: a golden mouse. Come near and it runs, and the owl's eyes go with it; the third time it
// goes to ground before the owl, and what it kept comes up. Where it hides is worked out from the world's seed and the
// owl's place, so every friend sees one mouse.
import { climateNoise, getClimateSeed, surfaceBlockAt } from '../../world/climate.ts';
import { chunkTrees } from '../../world/farTrees.ts';
import { siteHash } from '../../world/landmarkDesigns.ts';
import type { Flat } from '../../types/place.ts';
import type { Statue } from './statues.ts';

/** How often the mouse runs before it goes home. The record is how often it has: at HOME the chest is up, and from OPEN on
 *  it has been opened, for a rune (OPEN) or for coins (OPEN + 1). */
export const CHASES = 3, HOME = CHASES, OPEN = 4;
/** How near a player sends it running, how fast it goes (metres a second), and how long the chest takes to come up, ms. */
export const STARTLE_M = 3.4, RUN_MPS = 8.5, RISE_MS = 1500;
/** The owl's eyes, the top of its head, and where the mouse goes to ground, in the owl's own frame: metres right, up, front. */
export const EYES = Object.freeze({ apart: 0.43, up: 6.95, z: -3.64 });
export const PERCH = Object.freeze({ up: 7.42, z: -4.42 });
export const BURROW = Object.freeze({ x: 0, z: 6.5 });

/** A place in the owl's frame, in the world. */
export function fromOwl({ x, z, yaw }: Statue, at: Flat): Flat {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + at.x * c + at.z * s, z: z - at.x * s + at.z * c };
}

// To either side by turns, each a little further out.
const HIDES = [[0.95, 12], [-0.62, 16], [0.3, 20]] as const;
const AWRY = [0, 0.22, -0.22, 0.45, -0.45, 0.7], NEARER = [0, -2.5, 2.5, -5];
const DRY_M = 2.6, TREE_M = 2.6;

/** The three places the mouse hides, in the world: on dry ground about as high as the owl's, clear of trees. */
export function hidesOf(owl: Statue): Flat[] {
  const [cx, cz] = owl.key.split('_').map(Number), side = siteHash(cx, cz, 71) < 0.5 ? -1 : 1;
  const trees: Flat[] = [];
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) chunkTrees(climateNoise(), getClimateSeed(), cx + dx, cz + dz, (x, _y, z) => { trees.push({ x, z }); });
  const good = (p: Flat) => {
    const g = surfaceBlockAt(p.x, p.z);
    return !g.isWater && Math.abs(g.groundY + 0.5 - owl.y) < DRY_M && !trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < TREE_M);
  };
  return HIDES.map(([turn, far], i) => {
    const way = (turn + (siteHash(cx, cz, 72 + i) - 0.5) * 0.3) * side;
    for (const less of NEARER) for (const more of AWRY) {
      const p = fromOwl(owl, { x: Math.sin(way + more) * (far + less), z: Math.cos(way + more) * (far + less) });
      if (good(p)) return p;
    }
    return fromOwl(owl, { x: side * (i % 2 ? -5 : 5), z: 5 }); // the owl's own level ground
  });
}

/** Where the mouse is `ms` after its `n`th run began: how far along that run (`k` 0 to 1), and since when it has sat, ms. */
export function mouseAt(hides: readonly Flat[], burrow: Flat, n: number, ms: number): Flat & { k: number; sat: number } {
  const to = hides[n] ?? burrow, from = hides[n - 1];
  if (!from) return { ...to, k: 1, sat: ms };
  const far = Math.hypot(to.x - from.x, to.z - from.z), takes = (far / RUN_MPS) * 1000, k = Math.min(1, Math.max(0, ms / takes)), e = k * k * (3 - 2 * k);
  // It does not run straight: two bends, none at either end.
  const bend = Math.sin(e * Math.PI * 2) * Math.sin(e * Math.PI) * 1.5 / far;
  return { x: from.x + (to.x - from.x) * e - (to.z - from.z) * bend, z: from.z + (to.z - from.z) * e + (to.x - from.x) * bend, k, sat: ms - takes };
}

/** A saved count, made safe. */
export const foundOf = (raw: unknown): number => (Number.isInteger(raw) && (raw as number) >= 0 ? Math.min(raw as number, OPEN + 1) : 0);
