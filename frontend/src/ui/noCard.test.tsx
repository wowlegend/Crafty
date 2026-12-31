// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { whenLoaded } from '../../tests/_support/whenLoaded.js';

const page = vi.hoisted(() => ({ worlds: 0, loads: 0, card: Promise.resolve(false), scene: (): null => null }));
vi.mock('../GameScene.tsx', () => ({ GameScene: () => { page.worlds += 1; return page.scene(); } }));
vi.mock('../game/pageReload.ts', () => ({ reloadPage: () => { page.loads += 1; } }));
vi.mock('../render/rendererBackend.ts', async (actual) => ({ cardAgain: (await actual<typeof import('../render/rendererBackend.ts')>()).cardAgain, get cardFound() { return page.card; } }));

const save = { version: 1, saved_at: '2026-12-24T01:00:00.000Z', name: 'Foxholm', id: 'local_1', player_data: {}, game_state: { worldSeed: 5, hearthLit: true }, world_data: { blocks: [] }, progression: { level: 7, nightCount: 3, totalXP: 900 } };
beforeEach(() => { vi.resetModules(); Object.assign(page, { worlds: 0, loads: 0, card: Promise.resolve(false), scene: () => null }); });
afterEach(() => { cleanup(); delete (navigator as { gpu?: GPU }).gpu; sessionStorage.clear(); localStorage.clear(); vi.restoreAllMocks(); });

/** The page as it opens, with the world it goes on with, and what stands where the scene would. */
async function opened(inside: (scene: ReactNode) => ReactNode = (scene) => scene) {
  const { GameScene } = await import('./lazyScene.ts'), { useGameStore } = await import('../store/useGameStore.tsx');
  const { bootWorld, leaveTabNote } = await import('../game/worldBoot.ts'), saves = await import('../game/worldSaves.ts');
  const boot = () => bootWorld({ store: useGameStore, session: sessionStorage, saves });
  const began = boot(), shown = render(inside(<GameScene {...({} as Parameters<typeof GameScene>[0])} />));
  return { ...shown, began, store: useGameStore, buttons: () => shown.queryAllByRole('button').map((b) => b.textContent),
    /** App at pagehide, and the page that opens next. */
    next() { leaveTabNote(useGameStore.getState(), sessionStorage); useGameStore.setState(useGameStore.getInitialState(), true); return boot(); } };
}

it('a browser with no card to draw with is told so over the title, and nothing of the world runs', async () => {
  const { queryByTestId, getByRole, buttons } = await opened();
  const note = await whenLoaded(() => queryByTestId('no-card'));
  expect(note.textContent).toMatch(/newer browser/);
  expect(note.className, 'the title lies over it').toContain('standstill-first');
  expect(buttons(), 'a first visit has no worlds to take along').toEqual(['Send it to another device', 'Try again']);
  getByRole('button', { name: 'Try again' }).click();
  expect([page.worlds, page.loads]).toEqual([0, 1]);
});

it('one that has WebGPU and no card now is not sent to look for a newer browser', async () => {
  Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true });
  const { queryByTestId } = await opened();
  const note = await whenLoaded(() => queryByTestId('no-card'));
  expect(note.textContent).toMatch(/try again/i);
  expect(note.textContent).not.toMatch(/newer/);
});

it('once the browser has a card again the page opens anew by itself, and not again and again', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  try {
    let card: object | null = null;
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => card }, configurable: true });
    const { NoCard } = await import('./NoCard.tsx'), { useGameStore } = await import('../store/useGameStore.tsx');
    const first = render(<NoCard />);
    await pass(20_000);
    expect(page.loads, 'there is none yet').toBe(0);
    card = { info: {} };
    act(() => { useGameStore.getState().setShowWorldManager(true); });
    await pass(20_000);
    expect(page.loads, 'not while the player takes their worlds along').toBe(0);
    act(() => { useGameStore.getState().setShowWorldManager(false); });
    await pass(9000);
    expect(page.loads).toBe(1);
    first.unmount();
    render(<NoCard />);
    await pass(20_000);
    expect(page.loads).toBe(1);
    await pass(120_000);
    expect(page.loads, 'nor does it give up').toBe(2);
  } finally { vi.useRealTimers(); }
});

it('somebody who played here reaches the worlds of this browser, and goes on with theirs once there is a card again', async () => {
  localStorage.setItem('crafty_world_save_local_1', JSON.stringify(save));
  localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: 'local_1', name: 'Foxholm', saved_at: save.saved_at, created_at: save.saved_at, is_owner: true }]));
  const { queryByTestId, getByTestId, began, next, store } = await opened();
  expect(began, 'SETUP: the world opens').toMatchObject({ kind: 'world', id: 'local_1' });
  await whenLoaded(() => queryByTestId('no-card'));
  act(() => { getByTestId('no-card-worlds').click(); });
  expect([store.getState().showWorldManager, queryByTestId('no-card')], 'it lies over the page it opened').toEqual([true, null]);
  act(() => { store.getState().setShowWorldManager(false); });
  expect(queryByTestId('no-card')).not.toBeNull();
  expect(next(), 'after "Try again"').toMatchObject({ kind: 'world', id: 'local_1' });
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
