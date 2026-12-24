// seek.worker.ts: looks for the Lost Pup's trail and the caves round home in the world of the seed it is told (seek.ts).
import { homeIn } from '../../world/caves/where.ts';
import { climateNoise, seedClimate } from '../../world/climate.ts';
import { pupSite } from './where.ts';
import type { Found } from './seek.ts';

const page = self as unknown as { onmessage: ((e: MessageEvent<number>) => void) | null; postMessage(m: Found): void };
page.onmessage = ({ data: seed }) => {
  seedClimate(seed);
  const noise = climateNoise(), found = pupSite(noise), home = homeIn(noise);
  if (!found) { page.postMessage({ site: null, home }); return; }
  const { ground: _, ...site } = found;
  page.postMessage({ site, home });
};
