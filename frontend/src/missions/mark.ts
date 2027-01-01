// mark.ts: what every page works out of the missions by itself, as numbers by which two copies of the game are compared (net/sameGame.ts): where each
// stands and its rooms, what was made with no blueprint, and the islands of the Lantern Road. Whole ones, since browsers differ in the last digits of a sine.
import { landBeforeMissions } from '../world/heightAt.js';
import type { Noise } from '../world/worldNoise.ts';
import { lawsOf } from './lanterns/laws.ts';
import { roadNo, roadOf } from './lanterns/rules.ts';
import { placeOf } from './lanterns/shape.ts';
import { missionSites } from './sites.ts';
import { missionRooms, otherRooms } from './stamp.ts';

/** A day's first road, its next flight and the road past its lord: a page that deals them otherwise has its player up there on other ground, at another trial. */
const DAY = 20454, ROADS = [roadNo(DAY, 0), roadNo(DAY, 0, 1), roadNo(DAY, 1)];

export function markMissions(add: (v: number) => void, noise2D: Noise) {
  const landAt = landBeforeMissions(noise2D), says = (text: string) => { for (const c of text) add(c.charCodeAt(0)); };
  for (const [id, { x, z, turn, floor }] of Object.entries(missionSites(noise2D, landAt) as Record<string, { x: number; z: number; turn: number; floor: number }>)) {
    for (const v of [x, z, turn, floor]) add(v);
    missionRooms(id)?.data.forEach((v, i) => { if (v) { add(i); add(v); } });
  }
  for (const v of otherRooms(noise2D, landAt)) add(v);
  for (const no of ROADS) {
    const { steps, lord } = roadOf(no);
    says([lord.type, ...lord.natures, ...lawsOf(no)].join());
    steps.forEach((step, at) => step.forEach(({ trial, land, prize, seed }, side) => {
      const { x, h, z } = placeOf(no, at, side, step.length > 1);
      says(`${trial},${land},${prize}`);
      for (const v of [seed, x * 4, h * 4, z * 4]) add(Math.round(v));
    }));
  }
}
