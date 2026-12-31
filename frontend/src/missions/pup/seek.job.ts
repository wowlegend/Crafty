// seek.job.ts: looks for the Lost Pup's trail and the caves round home in the world of the seed it is told (seek.ts).
import { homeIn } from '../../world/caves/where.ts';
import { climateNoise, seedClimate } from '../../world/climate.ts';
import type { Tell } from '../../utils/helper.worker.ts';
import { pupSite } from './where.ts';
import type { Found } from './seek.ts';

export const job = (seed: number, tell: Tell) => {
  seedClimate(seed);
  const noise = climateNoise(), found = pupSite(noise), home = homeIn(noise);
  if (!found) { tell({ site: null, home } satisfies Found); return; }
  const { ground: _, ...site } = found;
  tell({ site, home } satisfies Found);
};
