import { expect, it, vi } from 'vitest';
import { fetchAhead, firstFiles, takeAhead } from './fetchAhead.ts';
import { villageThings } from './villageGeometry.ts';

it('fetches the mountains, the village, its people and your hero ahead, and far from home no village', () => {
  const home = firstFiles(null, 0);
  expect(home.filter((f) => f.includes('building-')).length).toBeGreaterThan(6);
  expect(home.filter((f) => f.includes('hub-')).length).toBe(4);
  expect(home.at(-5), 'the hero goes before the people').toContain('hero-warden');
  expect(firstFiles({ x: 900, z: 0 }, 1)).toEqual([...home.slice(0, 3), expect.stringContaining('hero-wayfinder')]);
  expect(home.slice(0, 3).join()).toMatch(/^\/range\/paint.*light.*seams/);
});

it('fetches no building that stands nowhere in the village', () => {
  const stands = new Set<string>(villageThings(() => 52, 52).map((thing) => thing.kind));
  const kinds = firstFiles(null, 0).flatMap((file) => /building-(\w+)/.exec(file)?.[1] ?? []);
  expect(kinds.filter((kind) => kind !== 'props' && !stands.has(kind))).toEqual([]); // the props are many in one file
});

it('fetches each once, a few at a time, and one that fails stops nothing', async () => {
  let under = 0, most = 0;
  const get = vi.fn(async (file: string) => { most = Math.max(most, ++under); await Promise.resolve(); under--; if (file === firstFiles(null, 0)[1]) throw new Error('offline'); return { ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }; });
  fetchAhead(['boss-dragon'], get as unknown as typeof fetch);
  for (let i = 0; i < 200; i++) await Promise.resolve();
  expect(get).toHaveBeenCalledTimes(firstFiles(null, 0).length + 1);
  expect(get.mock.calls[0]![0]).toBe('boss-dragon');
  expect(most).toBeLessThanOrEqual(3);
  const [one, lost] = firstFiles(null, 0);
  expect(await takeAhead(one!)).toBeInstanceOf(ArrayBuffer);
  expect(takeAhead(one!)).toBeNull();
  expect(await takeAhead(lost!)).toBeNull();
});
