// settleLand.ts: what a save decides of where the land's own things stand, told to a thread: the page, the terrain worker and the far land's each once a world.
import { clearOf, liveShut, shutCaves } from './caves/where.ts';
import { climateNoise } from './climate.ts';
import { landBeforeMissions } from './heightAt.ts';
import type { Point } from '../types/place.ts';
import { findRing, liveRing, standRing, type RingSpot } from './ringSpot.ts';

/** `ring` is where the great ring stands, `shut` the caves this world does without. */
export function settleLand(ring: RingSpot, shut: readonly string[]) {
  standRing(ring);
  shutCaves(shut);
}

/** Those of a saved world, whose player was left at `stood`. A save from before one of them had its place names none: it keeps clear of what was built. The save keeps both from
 *  then on, so what is built or dug later moves the ring nowhere and shuts no cave. */
export function savedLand(saved: { ringAt?: unknown; cavesShut?: unknown } | null | undefined, blocks: ReadonlyMap<string, number>, stood: Point | null = null): { ringAt: RingSpot; cavesShut: readonly string[] } {
  const noise = climateNoise();
  return { ringAt: liveRing(saved?.ringAt) ?? findRing(blocks, landBeforeMissions(noise)), cavesShut: liveShut(saved?.cavesShut) ?? clearOf(noise, blocks, stood) };
}
