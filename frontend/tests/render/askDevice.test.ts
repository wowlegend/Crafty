// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Not sure, not sure, and then an answer: a phone's page while the world's code arrives.
const { answers } = vi.hoisted(() => ({ answers: [] as (number | null)[] }));
vi.mock('../../src/render/deviceTest.ts', () => ({ gpuSpeed: async () => answers.shift() ?? null }));
vi.mock('../../src/render/rendererBackend.ts', async (real) => ({ ...await real<object>(), cardFound: Promise.resolve(true) }));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }));
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const visit = async () => {
  const { askDevice } = await import('../../src/render/askDevice.ts');
  await askDevice(); // no timer has run: the scene waited for one answer and no more
  return (await import('../../src/store/useGameStore.tsx')).useGameStore;
};

it('a page too busy to be sure asks again while the scene is on its way, and nothing waits for that', async () => {
  answers.splice(0, 9, null, null, 60);
  const state = await visit();
  expect(state.getState().qualityTier).toBe('low');
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.getState()).toMatchObject({ qualityTier: 'high', qualityCeiling: 'high', renderDistancePin: 'high' });
});

it('and leaves a scene that stands as it is', async () => {
  answers.splice(0, 9, null, 60);
  const state = await visit();
  state.setState({ gameCamera: {} as never });
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.getState().qualityTier).toBe('low');
  expect(answers).toEqual([60]);
});

it('goes on with the guess when the test itself is lost on the way: the page would open itself again for it, and end at the error screen', async () => {
  vi.doMock('../../src/render/deviceTest.ts', () => { throw new Error('Failed to fetch dynamically imported module'); });
  const state = await visit();
  await vi.advanceTimersByTimeAsync(3000);
  expect(state.getState().qualityTier).toBe('low');
});
