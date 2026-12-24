// seek.worker.ts: looks for the Lost Pup's trail in the world of the seed it is told (seek.ts).
import { climateNoise, seedClimate } from '../../world/climate.ts';
import { pupSite } from './where.ts';
import type { Found } from './seek.ts';

const page = self as unknown as { onmessage: ((e: MessageEvent<number>) => void) | null; postMessage(m: { site: Found }): void };
page.onmessage = ({ data: seed }) => {
  seedClimate(seed);
  const found = pupSite(climateNoise());
  if (!found) { page.postMessage({ site: null }); return; }
  const { ground: _, ...site } = found;
  page.postMessage({ site });
};
