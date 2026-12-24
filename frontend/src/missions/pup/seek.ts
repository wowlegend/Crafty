// seek.ts: has a worker look for the Lost Pup's trail (where.ts) and the caves round home, two thirds of a second of a slow page's time in every world.
// The missions, the opening film and the great trees wait for them; the page looks for itself, a few milliseconds at a time, where no worker answers.
import { climateNoise, getClimateSeed } from '../../world/climate.ts';
import { findPupSite, keepPupSite, pupSiteKnown, type PupSite } from './where.ts';
import type { Noise2D } from './trail.ts';
import { homeFound, type Cave } from '../../world/caves/where.ts';
import SeekWorker from './seek.worker.ts?worker';

/** What a worker that was lost, or whose script never came, is waited for. */
const LOST_MS = 4000;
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
    const worker = new SeekWorker();
    const answer = await new Promise<Found | null>((done) => {
      const lost = setTimeout(() => done(null), LOST_MS);
      worker.onmessage = ({ data }: MessageEvent<Found>) => { clearTimeout(lost); done(data); };
      worker.onerror = () => { clearTimeout(lost); done(null); };
      worker.postMessage(getClimateSeed());
    });
    worker.terminate();
    if (answer) { homeFound(noise2D, answer.home); keepPupSite(noise2D, answer.site); return; }
  }
  await findPupSite(noise2D);
}
export { pupSiteKnown };
