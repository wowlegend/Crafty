// @vitest-environment jsdom
// Two tabs on one world: the one that saved last keeps it. The other's saves are refused, and its page says so and offers the newer world; half an
// hour of play was once written over in silence. A tab here is a set of the game's own modules over the one localStorage.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { closeBrowser, freshBrowser, later, listed, manageWorlds, onDisk, open, put, tab } from '../_support/page.jsx';
import { STRINGS } from '../../src/i18n/strings.ts';

const WORLD = 'keep';
const coins = () => onDisk(WORLD).progression.coins;

beforeEach(async () => { freshBrowser(); await put(WORLD, { coins: 100 }, { name: 'Skyhold Keep' }); });
afterEach(closeBrowser);

/** A tab that has opened the world, with its real autosave and nothing drawn. `play` earns and saves, and answers what the tab was told. */
async function openTab() {
  later();
  vi.resetModules();
  const { useGameStore } = await import('../../src/store/useGameStore.tsx');
  const boot = await import('../../src/game/worldBoot.ts');
  const { listWorlds, readWorld } = await import('../../src/game/worldSaves.ts');
  const { installAutosave } = await import('../../src/game/autosave.ts');
  boot.bootWorld({ store: useGameStore, session: null, saves: { listWorlds, readWorld } });
  useGameStore.setState({ gameStarted: true });
  const off = installAutosave(useGameStore, { save: () => {} });
  const g = useGameStore.getState;
  return { g, off, play: (earned, minutes = 1) => { later(minutes); g().addCoins(earned); boot.saveWorldInPlay(g); return g().slotConflict; } };
}
/** A browser tells every other page when one writes. */
const tell = (key = 'crafty_world_saves') => window.dispatchEvent(new StorageEvent('storage', { key }));

it('the stale one is refused, however often, and the newer one saves on', async () => {
  const a = await openTab();
  expect([a.play(5), a.play(5), coins()]).toEqual([null, null, 110]);
  const b = await openTab();
  expect([b.g().coins, b.play(1000, 30), coins()]).toEqual([110, null, 1110]);
  for (let i = 0; i < 2; i++) expect([a.play(1), coins()]).toEqual([{ id: WORLD }, 1110]);
  expect([b.play(2), coins()]).toEqual([null, 1112]);
});

it('so is one of two that opened a save from before saves had a time', async () => {
  localStorage.setItem('crafty_world_saves', JSON.stringify(listed().map(({ saved_at: _, ...world }) => world)));
  const a = await openTab(), b = await openTab();
  expect([b.play(1000), a.play(5), coins()]).toEqual([null, { id: WORLD }, 1100]);
});

it('it is told as soon as the other saves, and not by its own save or by anything else that is written', async () => {
  const a = await openTab();
  a.play(5);
  tell();
  tell('crafty_settings');
  expect(a.g().slotConflict).toBeNull();
  const b = await openTab();
  b.play(1000);
  tell();
  expect([a.g().slotConflict, b.g().slotConflict]).toEqual([{ id: WORLD }, null]);
  a.off();
  b.off();
});

it('deleted in the other by the player, the world does not come back, and the tab that plays it is told at once; only gone from the list, it is saved again', async () => {
  const { deleteWorld, deleteWorldByHand } = await import('../../src/game/worldSaves.ts');
  const a = await openTab();
  a.play(5);
  deleteWorld(WORLD); // as a world is dropped that nobody had played in yet
  expect([a.play(5), coins()]).toEqual([null, 110]);
  deleteWorldByHand(WORLD);
  tell();
  expect(a.g().slotConflict).toEqual({ id: WORLD, deleted: true });
  expect([a.play(5), listed(), onDisk(WORLD)]).toEqual([{ id: WORLD, deleted: true }, [], null]);
  a.off();
});

describe('the page', () => {
  it('says so, over the title\'s Continue and with no Resume in the way, and its Reload opens the newer save', async () => {
    const g = await open();
    expect(screen.queryByTestId('slot-conflict-panel')).toBeNull();
    act(() => { tab.store.setState({ isSpawnChunkLoaded: true, worldDrawn: true, slotConflict: { id: WORLD } }); });
    expect(screen.getByTestId('slot-conflict-panel').textContent).toContain(STRINGS.en['save.otherTab']);
    await act(async () => { fireEvent.click(screen.getByTestId('title-continue')); });
    expect([g().gameStarted, screen.queryByTestId('resume-overlay')]).toEqual([true, null]);
    fireEvent.click(screen.getByTestId('slot-conflict-reload'));
    expect(tab.reloads).toEqual([{ world: WORLD }]);
  }, 30000);

  it('the World Manager\'s Save is the same save: it renames nothing, and a stale one is refused and said', async () => {
    const [before] = listed(), g = await open();
    act(() => { g().addCoins(7); tab.store.setState({ gameStarted: true }); });
    await manageWorlds();
    fireEvent.click(screen.getByTestId('world-save'));
    const { saved_at: _, ...entry } = before;
    expect([coins(), listed()[0]]).toEqual([107, expect.objectContaining(entry)]);
    await put(WORLD, { coins: 5000 }, { name: 'Skyhold Keep' }); // by another tab
    act(() => { g().addCoins(1); });
    fireEvent.click(screen.getByTestId('world-save'));
    expect([coins(), screen.queryAllByText(STRINGS.en['save.otherTab']).length > 0]).toEqual([5000, true]);
  }, 30000);
});
