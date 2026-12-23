// where.ts: the treasure island of this world's pirate sea (sea/seaLand.js), as the giant's place. The land there is level
// sand and nothing else: the hill in its middle is the giant (plan.ts).
import { landBeforeMissions } from '../../world/heightAt.js';
import { pirateSea } from '../../sea/pirateSea.js';
import type { Flat } from '../../types/place.ts';

type Noise2D = (x: number, y: number) => number;
export interface GiantSite extends Flat {
  /** The height feet stand at on its sand; its own frame is the world's, unturned. */
  y: number; floor: number; turn: 0;
  /** On the sand by the landing, where a player who fell here rises. */
  beach: Flat;
}

const byNoise = new WeakMap<Noise2D, GiantSite>();

export function giantSite(noise2D: Noise2D): GiantSite {
  let site = byNoise.get(noise2D);
  if (!site) {
    const isle = pirateSea(noise2D, landBeforeMissions(noise2D)).islands.find((i: { id: string }) => i.id === 'sleeper')!;
    const { x, z, spots: { beach } } = isle as unknown as { x: number; z: number; spots: { beach: { x: number; y: number; z: number } } };
    byNoise.set(noise2D, site = Object.freeze({ x, z, y: beach.y, floor: beach.y, turn: 0, beach: { x: beach.x, z: beach.z } }));
  }
  return site;
}
