// seek.ts: has a helper look for the Lost Pup's trail (where.ts) and the caves round home, two thirds of a second of a slow page's time in every world.
// The missions, the opening film and the great trees wait for them; the page looks for itself, a few milliseconds at a time, where none answers.
import { climateNoise, getClimateSeed } from '../../world/climate.ts';
import { findPupSite, keepPupSite, pupSiteKnown, type PupSite } from './where.ts';
import type { Noise2D } from './trail.ts';
import { homeFound, type Cave } from '../../world/caves/where.ts';
import { helper } from '../../utils/helpers.ts';

/** After so long the page looks too, beside a helper that was lost or whose script never came; on a slow visit it is only late, and whoever has it first ends the search. */
const LOST_MS = 12000;
export interface Found { site: Omit<PupSite, 'ground'> | null; home: Cave[] }

const asked = new WeakMap<Noise2D, Promise<void>>();
export function seekPupSite(noise2D: Noise2D): Promise<void> {
  let on = asked.get(noise2D);
  if (!on) asked.set(noise2D, on = seek(noise2D));
  return on;
}
async function seek(noise2D: Noise2D) {
  if (pupSiteKnown(noise2D)) return;
  if (typeof Worker !== 'undefined' && noise2D === climateNoise()) {
    const worker = helper('seek');
    const answer = new Promise<Found | null>((done) => {
      worker.onmessage = ({ data }: MessageEvent<Found>) => done(data);
      worker.onerror = () => done(null);
      worker.postMessage(getClimateSeed());
    }).then(async (found) => { if (!found) await findPupSite(noise2D); else { homeFound(noise2D, found.home); keepPupSite(noise2D, found.site); } });
    let late: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([answer, new Promise((go) => { late = setTimeout(go, LOST_MS); }).then(() => findPupSite(noise2D))]).finally(() => clearTimeout(late));
    worker.terminate();
    return;
  }
  await findPupSite(noise2D);
}
export { pupSiteKnown };
