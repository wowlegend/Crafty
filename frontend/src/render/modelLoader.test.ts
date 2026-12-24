import { expect, it, vi } from 'vitest';
import { loadModel } from './modelLoader.ts';

const under = { now: 0, most: 0 };
vi.mock('./readModel.ts', () => ({
  readModel: async (url: string, place: () => Promise<unknown>) => {
    if (url.includes('lost')) throw new Error('offline');
    await place();
    under.most = Math.max(under.most, ++under.now);
    if (url.includes('torn')) { under.now--; throw new Error('torn'); }
    return { scene: {} };
  },
}));
vi.mock('./packPictures.ts', () => ({ packPictures: async () => { await new Promise((go) => { setTimeout(go, 1); }); under.now--; } }));

it('unpacks a village two models at a time, and one that fails holds nobody up', async () => {
  const all = await Promise.allSettled(['a', 'torn', 'lost', 'b', 'torn2', 'c', 'd', 'lost2', 'e', 'f'].map((url) => loadModel(url)));
  expect(all.filter((r) => r.status === 'fulfilled').length).toBe(6);
  expect(under).toEqual({ now: 0, most: 2 });
});

it('lets one that comes first in at once, and is back to two after it', async () => {
  under.most = 0;
  const came: string[] = [], load = (url: string, rank?: 'first') => loadModel(url, rank).then(() => { came.push(url); });
  const village = ['smith', 'guide', 'healer', 'ox'].map((url) => load(url));
  while (under.now < 2) await Promise.resolve();
  await Promise.all([...village, load('dragon', 'first')]);
  expect(came.indexOf('dragon')).toBeLessThan(came.indexOf('healer'));
  expect(under).toEqual({ now: 0, most: 3 });
  under.most = 0;
  await Promise.all(['a', 'b', 'c', 'd'].map((url) => load(url)));
  expect(under.most).toBe(2);
});
