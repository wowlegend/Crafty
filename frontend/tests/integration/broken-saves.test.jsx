// @vitest-environment jsdom
// A broken save cannot keep a player out. Every visit loads the newest one before the first picture, so what breaks there would break every reload.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { closeBrowser, freshBrowser, leave, listed, note, onDisk, open, put, saved, tab } from '../_support/page.jsx';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { attemptBoot, bootWorld, leaveTabNote } from '../../src/game/worldBoot.ts';
import { FIRST_WORLD_SEED, STACKED } from '../../src/world/worldSeed.ts';
import { STRINGS } from '../../src/i18n/strings.ts';
import { BootSettle } from '../../src/systems/BootSettle.tsx';

const loop = vi.hoisted(() => ({ frame: null }));
vi.mock('@react-three/fiber', async (importOriginal) => ({ ...(await importOriginal()), useFrame: (cb) => { loop.frame = cb; } })); // for BootSettle alone
// Nothing in a save makes the load throw any more, so the throw is stood in, for one world only, at the worst place left: after the save is applied and
// its slot claimed.
vi.mock('../../src/game/worldSaves.ts', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, setActiveWorldId: (id) => { if (id === 'broken') throw new TypeError('a save this build cannot read'); return real.setActiveWorldId(id); } };
});

const ATTEMPT = 'crafty.bootAttempt';
const attempt = () => JSON.parse(sessionStorage.getItem(ATTEMPT) || 'null');
const g = useGameStore.getState;
/** Boot `save` in this file's own store, as a visit does. */
const boot = (save, session = null) => bootWorld({ store: useGameStore, session, saves: { listWorlds: () => [{ id: 'odd', name: 'Odd', is_owner: true }], readWorld: () => save } }).kind;

beforeEach(() => { freshBrowser(); useGameStore.setState(useGameStore.getInitialState(), true); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(closeBrowser);

it('of the blocks a save holds, those that are blocks are kept, and the world can be told of them', async () => {
  await put('odd', { worldSeed: FIRST_WORLD_SEED - STACKED }); // of before the rocks: its blocks are asked whether one may rise (world/worldMint.ts)
  for (const [blocks, kept] of [
    [[[5, 3], ['1_40_2', 3], ['a_b_c', 3], ['4_41', 3], [null, 1], ['-3_40_-7', 5], ['7_40_7'], null, 'x', 7], ['1_40_2', '-3_40_-7']],
    [5, []],
  ]) {
    const save = onDisk('odd');
    save.world_data.blocks = blocks;
    expect(boot(save)).toBe('world');
    const sent = [];
    g().setTerrainWorker({ postMessage: (m) => sent.push(m) });
    expect([[...g().worldBlocks.keys()], sent.flatMap((m) => (m.type === 'load_modifications' ? m.payload.modifications : [])).length]).toEqual([kept, kept.length]);
  }
});

it('one that breaks as it loads leaves nothing of itself: the title says so, and a new world is saved beside it', async () => {
  await put('broken', { coins: 77, worldSeed: 777 }, { name: 'Broken Keep' });
  const was = localStorage.getItem('crafty_world_save_broken');
  const page = await open();
  expect(screen.getByTestId('title-held').textContent).toBe(STRINGS.en['menu.heldUnreadable'].replace('{name}', 'Broken Keep'));
  expect([screen.queryByTestId('title-continue'), page().coins, page()._sessionWorldId]).toEqual([null, 0, null]);
  expect((await import('../../src/world/climate.ts')).getClimateSeed()).toBe(FIRST_WORLD_SEED);
  fireEvent.click(screen.getByTestId('title-start'));
  act(() => { page().addCoins(3); });
  saved();
  expect(localStorage.getItem('crafty_world_save_broken')).toBe(was);
  expect(listed().filter((w) => w.id !== 'broken').map((w) => onDisk(w.id).progression.coins)).toEqual([3]);
}, 30000);

it('what a load has to say is kept for play, and dropped with a load that failed', () => {
  const { loadWorldData } = g();
  for (const fails of [false, true]) {
    useGameStore.setState({ addNotification: null, _bootNotices: [], loadWorldData: () => { g().addNotification('notice.dawn', 'reward'); if (fails) throw new Error('broken'); } });
    expect([boot({ name: 'Odd' }), g()._bootNotices]).toEqual(fails ? ['none', []] : ['world', [['notice.dawn', 'reward']]]);
  }
  useGameStore.setState({ loadWorldData });
});

describe('a world that breaks as it mounts', () => {
  const at = () => ({ crash: !!screen.queryByTestId('error-boundary'), start: !!screen.queryByTestId('title-start'), goOn: !!screen.queryByTestId('title-continue'), held: screen.queryByTestId('title-held')?.textContent ?? null });

  it('is held on the title at the next visit, with why, and at the one after; Open it anyway opens it', async () => {
    await put('keep', { coins: 40 }, { name: 'Skyhold Keep' });
    tab.breaksIn = 'keep';
    let page = await open();
    expect([page()._sessionWorldId, at().crash, attempt()]).toEqual(['keep', true, { world: 'keep', broke: true }]);
    for (let visit = 0; visit < 2; visit++) {
      leave();
      page = await open();
      expect(at()).toEqual({ crash: false, start: true, goOn: false, held: STRINGS.en['menu.heldStopped'].replace('{name}', 'Skyhold Keep') });
      expect([page()._sessionWorldId, page().coins]).toEqual([null, 0]);
    }
    fireEvent.click(screen.getByTestId('title-held-retry'));
    expect([tab.reloads, note()]).toEqual([[{ world: 'keep' }], { world: 'keep' }]);
    leave();
    page = await open();
    expect([page()._sessionWorldId, at().crash]).toEqual(['keep', true]);
  }, 60000);

  it('one that ran is not: its first frame takes the mark back', async () => {
    await put('fine', { coins: 12 });
    await open();
    expect([at().crash, attempt()]).toEqual([false, null]);
    leave();
    const page = await open();
    expect([at(), page().coins]).toEqual([{ crash: false, start: false, goOn: true, held: null }, 12]);
  }, 30000);

  it('nor is one whose scene had not come down the line when the page was left', async () => {
    await put('odd');
    const save = onDisk('odd'), refresh = () => { leaveTabNote(g(), sessionStorage); return boot(save, sessionStorage); };
    expect([boot(save, sessionStorage), refresh()]).toEqual(['world', 'world']);
    attemptBoot(sessionStorage, g()._bootAttempt); // the scene is about to mount
    expect(refresh(), 'one page put away as its world came').toBe('world');
    attemptBoot(sessionStorage, g()._bootAttempt);
    expect(refresh(), 'two in a row').toBe('held');
  });

  it('a page takes back its own mark, at the first frame after it has mounted, and no other', () => {
    useGameStore.setState({ _bootAttempt: 'a' });
    for (const [world, left] of [['a', null], ['b', { world: 'b' }]]) {
      sessionStorage.setItem(ATTEMPT, JSON.stringify({ world }));
      render(<BootSettle />);
      expect(attempt()).toEqual({ world });
      act(() => { loop.frame(); });
      expect(attempt()).toEqual(left);
      cleanup();
    }
  });
});
