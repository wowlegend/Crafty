import { afterEach, expect, it, vi } from 'vitest';
import { climateNoise, seedClimate } from '../../src/world/climate.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { homeCaves } from '../../src/world/caves/where.ts';
import { seekPupSite } from '../../src/missions/pup/seek.ts';
import { pupSite, pupSiteKnown } from '../../src/missions/pup/where.ts';

const line = vi.hoisted(() => ({ up: true }));
vi.mock('../../src/missions/pup/seek.worker.ts?worker', () => ({ default: class {
  onmessage: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null;
  async postMessage(seed: number) {
    if (!line.up) { this.onerror?.({}); return; }
    const page = { postMessage: (data: unknown) => { this.onmessage?.({ data: structuredClone(data) }); } } as { onmessage?(e: unknown): void; postMessage(m: unknown): void };
    vi.stubGlobal('self', page);
    vi.resetModules(); // the worker's own copy of the world
    await import('../../src/missions/pup/seek.worker.ts');
    page.onmessage!({ data: seed });
  }
  terminate() {}
} }));
afterEach(() => { vi.unstubAllGlobals(); });

it.each([[true, 4711], [false, 4712]])('the trail and the home caves are the same by a worker (%s) as found here', async (up, seed) => {
  line.up = up;
  vi.stubGlobal('Worker', class {});
  seedClimate(seed);
  const noise = climateNoise(), own = makeWorldNoise(seed).noise2D;
  await seekPupSite(noise);
  expect(pupSiteKnown(noise)).toBe(true);
  const { ground, ...site } = pupSite(noise)!, { ground: here, ...there } = pupSite(own)!;
  expect(site).toEqual(there);
  expect(ground(40, 60)).toBe(here(40, 60));
  expect(homeCaves(noise)).toEqual(homeCaves(own));
});
