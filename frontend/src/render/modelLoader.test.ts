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
  const all = await Promise.allSettled(['a', 'torn', 'lost', 'b', 'torn2', 'c', 'd', 'lost2', 'e', 'f'].map(loadModel));
  expect(all.filter((r) => r.status === 'fulfilled').length).toBe(6);
  expect(under).toEqual({ now: 0, most: 2 });
});
