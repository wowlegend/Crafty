// settleLand.ts: what a save decides of where the land's own things stand, told to a thread: the page, the terrain worker and the far land's each once a world.
import { clearOf, liveShut, shutCaves } from './caves/where.ts';
import { climateNoise } from './climate.ts';
import { landBeforeMissions } from './heightAt.ts';
import type { Point } from '../types/place.ts';
import { findRing, liveRing, standRing, type RingSpot } from './ringSpot.ts';
import { CARVED, resolveWorldSeed, says, SPRINGS_CAME } from './worldSeed.ts';

/** `ring` is where the great ring stands, `shut` the caves this world does without. */
export function settleLand(ring: RingSpot, shut: readonly string[]) {
  standRing(ring);
  shutCaves(shut);
}

/** Those of a saved world, whose player was left at `stood`. A save from before one of them had its place names none: it keeps clear of what was built. The save keeps both from
 *  then on, so what is built or dug later moves the ring nowhere and shuts no cave. `seed`: what it is played on from now on, for when its mountains have only now been
 *  carved, and the caves in them with them. `begun`: a world that had caves from its first day has none shut; for some hours of 31 December 2026 a load shut those that
 *  its player had been in, and here they are again. */
export function savedLand(saved: { ringAt?: unknown; cavesShut?: unknown; worldSeed?: unknown } | null | undefined, blocks: ReadonlyMap<string, number>, stood: Point | null = null, seed = resolveWorldSeed(saved?.worldSeed), begun?: string): { ringAt: RingSpot; cavesShut: readonly string[] } {
  const carved = says(seed, CARVED) !== says(resolveWorldSeed(saved?.worldSeed), CARVED);
  const noise = climateNoise(), shut = Date.parse(begun ?? '') >= SPRINGS_CAME ? [] : liveShut(saved?.cavesShut);
  return { ringAt: liveRing(saved?.ringAt) ?? findRing(blocks, landBeforeMissions(noise)), cavesShut: shut && !carved ? shut : [...new Set([...shut ?? [], ...clearOf(noise, blocks, stood)])] };
}
