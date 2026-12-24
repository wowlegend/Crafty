// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { whenLoaded } from '../../tests/_support/whenLoaded.js';

const page = vi.hoisted(() => ({ worlds: 0, loads: 0, card: Promise.resolve(false), scene: (): null => null }));
vi.mock('../GameScene.tsx', () => ({ GameScene: () => { page.worlds += 1; return page.scene(); } }));
vi.mock('../game/pageReload.ts', () => ({ reloadPage: () => { page.loads += 1; } }));
vi.mock('../render/rendererBackend.ts', () => ({ get cardFound() { return page.card; } }));

beforeEach(() => { vi.resetModules(); Object.assign(page, { worlds: 0, loads: 0, card: Promise.resolve(false), scene: () => null }); });
afterEach(() => { cleanup(); delete (navigator as { gpu?: GPU }).gpu; sessionStorage.clear(); vi.restoreAllMocks(); });

/** The page as it opens, and what stands where the scene would. */
async function opened(inside: (scene: ReactNode) => ReactNode = (scene) => scene) {
  const { GameScene } = await import('./lazyScene.ts');
  return render(inside(<GameScene {...({} as Parameters<typeof GameScene>[0])} />));
}

it('a browser with no card to draw with is told so over the title, and nothing of the world runs', async () => {
  const { queryByTestId, getByRole } = await opened();
  const note = await whenLoaded(() => queryByTestId('no-card'));
  expect(note.textContent).toMatch(/newer browser/);
  expect(note.className, 'the title lies over it').toContain('standstill-first');
  getByRole('button').click();
  expect([page.worlds, page.loads]).toEqual([0, 1]);
});

it('one that has WebGPU and no card now is not sent to look for a newer browser', async () => {
  Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true });
  const { queryByTestId } = await opened();
  const note = await whenLoaded(() => queryByTestId('no-card'));
  expect(note.textContent).toMatch(/try again/i);
  expect(note.textContent).not.toMatch(/newer/);
});

it('a card that goes for good while the scene is set up leaves the same word, and any other fault the crash screen', async () => {
  const { ErrorBoundary } = await import('./ErrorBoundary.tsx');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  page.card = Promise.resolve(true);
  const { NoDevice } = await import('../render/pageDevice.ts');
  page.scene = () => { throw new NoDevice('no adapter'); };
  const lost = await opened();
  await whenLoaded(() => lost.queryByTestId('no-card'));
  expect(lost.queryByTestId('no-card')).not.toBeNull();
  cleanup();
  page.scene = () => { throw new Error('a fault'); };
  const broken = await opened((scene) => <ErrorBoundary>{scene}</ErrorBoundary>);
  await whenLoaded(() => broken.queryByTestId('error-boundary'));
  expect([broken.queryByTestId('no-card'), broken.queryByTestId('error-boundary')?.textContent]).toEqual([null, expect.stringContaining('a fault')]);
});
