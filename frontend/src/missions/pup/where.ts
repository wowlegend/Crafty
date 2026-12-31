// where.ts — this world's trail (trail.ts), found once for each noise, on whichever side of the game asks: the terrain worker
// keeps the trees off it, and the main thread runs the story over it.
import { BLOCK_ID } from '../../world/blockIds.js';
import { columnSurface } from '../../world/columnSurface.js';
import { LAIR_SITE, landBeforeMissions } from '../../world/heightAt.js';
import { isDeep, lawAt } from '../../world/law.ts';
import { SEAL_CLEAR_M, missionSites } from '../sites.ts';
import { outOfSight } from '../../utils/turns.ts';
import { trailSteps, type Noise2D, type Spot, type Trail } from './trail.ts';

export interface PupSite extends Trail {
  /** Where its great stone stands (missions/mend): beside the hound's rest, the way it faces home. */
  seal: Spot;
  /** The land's height. */
  ground(x: number, z: number): number;
}

/** The levellest dry ground by the hound's rest, off the way to it: under the stone's steps, and before it, where it is seen from. */
function besideRest(trail: Trail, ground: (x: number, z: number) => { exact: number; wet: boolean }): Spot {
  let best: Spot = trail, least = Infinity;
  for (const far of [11, 14, 18]) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, x = trail.x + Math.cos(a) * far, z = trail.z + Math.sin(a) * far, home = Math.hypot(x, z) || 1, mid = ground(x, z);
    if (mid.wet || trail.points.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
    let off = far * 0.03;
    for (let k = 0; k < 6 && off < least; k++) { const g = ground(x + Math.cos(k * 1.047) * 4, z + Math.sin(k * 1.047) * 4); off += g.wet ? 9 : Math.abs(g.exact - mid.exact); }
    // The stone faces the Hearth.
    if (off < least) off += Math.max(0, ground(x - (x / home) * 8, z - (z / home) * 8).exact - mid.exact - 0.5) * 2;
    if (off < least) { least = off; best = { x, z }; }
  }
  return best;
}

const byNoise = new WeakMap<Noise2D, PupSite | null>();

/** The search for a world's trail (trail.ts trailSteps), and what it finds kept. */
function* siteSteps(noise2D: Noise2D): Generator<void, void> {
  const law = lawAt(noise2D), ground = (x: number, z: number) => {
    const c = columnSurface(noise2D, Math.round(x), Math.round(z));
    return { y: c.surfaceY, exact: c.groundY, wet: isDeep(law, c.surfaceY) || c.river.strength > 0, cold: c.surfaceBlock === BLOCK_ID.snow };
  };
  const trail = yield* trailSteps(noise2D, ground, [...Object.values(missionSites(noise2D, landBeforeMissions(noise2D))) as Spot[], LAIR_SITE]);
  keepPupSite(noise2D, trail && { ...trail, seal: besideRest(trail, ground) });
}
/** The place in the world of `noise2D`, found by whoever looked for it (seek.ts). */
export function keepPupSite(noise2D: Noise2D, site: Omit<PupSite, 'ground'> | null) {
  if (!byNoise.has(noise2D)) byNoise.set(noise2D, site && Object.freeze({ ...site, ground: (x: number, z: number) => columnSurface(noise2D, x, z).groundY }));
}

/** The Lost Pup's place in the world of `noise2D`: trail.ts trailSteps's answer, with `ground(x, z)` the land's height. */
export function pupSite(noise2D: Noise2D): PupSite | null {
  if (!byNoise.has(noise2D)) for (const search = siteSteps(noise2D); !search.next().done;);
  return byNoise.get(noise2D) as PupSite | null;
}

export const pupSiteKnown = (noise2D: Noise2D) => byNoise.has(noise2D);

const searches = new WeakMap<Noise2D, Promise<void>>();
/** Finds it a few milliseconds at a time, where no worker does (seek.ts); more at a time while nobody sees the world, since the missions and the opening film wait for it,
 *  and on a slow page fifty turns took ten seconds. Whoever asks for it meanwhile waits for the same search. */
export function findPupSite(noise2D: Noise2D, sliceMs = () => (outOfSight() ? 100 : 4)): Promise<void> {
  let on = searches.get(noise2D);
  if (!on) searches.set(noise2D, on = searchSlowly(noise2D, sliceMs));
  return on;
}
async function searchSlowly(noise2D: Noise2D, sliceMs: () => number) {
  if (byNoise.has(noise2D)) return;
  const search = siteSteps(noise2D);
  for (let until = performance.now() + sliceMs(); !search.next().done;) {
    if (performance.now() < until) continue;
    await new Promise((next) => { setTimeout(next, 0); });
    if (byNoise.has(noise2D)) return;
    until = performance.now() + sliceMs();
  }
}

const CLEAR_M = 4, REST_CLEAR_M = 8;

/** Metres from (x, z) to the middle of the great stone by the pup's rest, or Infinity far from it. */
export function pupSealDistance(noise2D: Noise2D, x: number, z: number): number {
  const d = Math.hypot(x, z);
  if (d < 130 || d > 660) return Infinity;
  const site = pupSite(noise2D);
  return site ? Math.hypot(x - site.seal.x, z - site.seal.z) : Infinity;
}

/** Whether a column is one the trail keeps bare of trees: a trunk hides in that storm until it is walked into. */
export function onPupTrail(noise2D: Noise2D, x: number, z: number): boolean {
  const d = Math.hypot(x, z);
  if (d < 130 || d > 660) return false; // the rings and the way walked from them (trail.ts)
  const site = pupSite(noise2D);
  if (!site) return false;
  const pts = site.points, end = pts[pts.length - 1];
  if (Math.hypot(x - site.seal.x, z - site.seal.z) < SEAL_CLEAR_M || Math.hypot(x - site.x, z - site.z) < REST_CLEAR_M || Math.hypot(x - end.x, z - end.z) < REST_CLEAR_M) return true;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z;
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < CLEAR_M) return true;
  }
  return false;
}
