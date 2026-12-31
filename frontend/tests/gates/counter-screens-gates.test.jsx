// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { SoundProvider } from '../../src/audio/SoundManager.jsx';
import '../../src/ui/panels/panelBundle.js'; // merges the counters' lines
import { CratePanel } from '../../src/ui/crates/CratePanel.jsx';
import { CRATE, EMPTY_CRATES, ODDS, forgeable } from '../../src/game/crates.js';
import { CRATE_WEAPONS, TEMPER_MAX, giantOf } from '../../src/game/weapons.ts';
import { TradingInterface } from '../../src/ui/TradingInterface.tsx';
import { ChestInventoryPanel } from '../../src/ui/ChestInventoryPanel.jsx';
import { WorldManager } from '../../src/ui/menu/WorldManager.tsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { listWorlds, readWorld, renameWorld, writeWorld } from '../../src/game/worldSaves.js';
import { buildSaveData } from '../../src/game/saveSchema.ts';
import { reloadPage } from '../../src/game/pageReload.ts';
import { net, setNetRole } from '../../src/net/role.js';
import { setFriends } from '../../src/net/players.js';

vi.mock('../../src/game/pageReload.ts', () => ({ reloadPage: vi.fn() }));

const NOOP = () => {};
beforeEach(() => { localStorage.clear(); });
afterEach(cleanup);

describe('the crate', () => {
  const state = (o) => useGameStore.setState({ coins: 0, inventory: { blocks: {} }, crates: { ...EMPTY_CRATES }, questSpine: { index: 3 }, ...o });

  it('a new player\'s first one shows what it held, with no chances and no shop, and Equip closes it', () => {
    const close = vi.fn();
    state({ inventory: { blocks: { [CRATE]: 1 } }, questSpine: { index: 0 }, equipment: { weapon: null } });
    render(<SoundProvider><CratePanel onClose={close} /></SoundProvider>);
    fireEvent.click(screen.getByTestId('crate-open'));
    if (screen.queryByTestId('crate-lid')) fireEvent.click(screen.getByTestId('crate-lid'));
    fireEvent.click(screen.getByTestId('crate-reel'));
    expect([screen.queryByTestId('crate-odds'), screen.queryByTestId('crate-open')]).toEqual([null, null]);
    fireEvent.click(screen.getByTestId('crate-equip'));
    expect(close).toHaveBeenCalledOnce();
  });

  it('the free one Bram offers can be opened before the first night is over too', () => {
    state({ questSpine: { index: 2 }, equipment: { weapon: null }, selectedVillager: { role: 'merchant', npcName: 'Bram' }, showTradingInterface: true });
    const stall = render(<SoundProvider><TradingInterface villager={useGameStore.getState().selectedVillager} onClose={NOOP} /></SoundProvider>);
    fireEvent.click(screen.getByTestId('merchant-see-crates'));
    expect(useGameStore.getState().showCrates).toBe(true);
    stall.unmount();
    render(<SoundProvider><CratePanel onClose={NOOP} /></SoundProvider>);
    expect(screen.getByTestId('crate-odds')).toBeTruthy();
    fireEvent.click(screen.getByTestId('crate-open'));
    expect(useGameStore.getState().crates).toMatchObject({ opened: 1, gift: false });
    useGameStore.setState({ showCrates: false });
  });

  it('shows every chance before a coin is spent, and only opens one the purse can pay for', () => {
    state({ crates: { ...EMPTY_CRATES, gift: false }, coins: 3 });
    render(<CratePanel onClose={NOOP} />);
    for (const pct of Object.values(ODDS)) expect(screen.getByTestId('crate-odds').textContent).toContain(`${pct}%`);
    expect(screen.getByTestId('crate-open').disabled).toBe(true);
    expect(screen.getByTestId('crate-short')).toBeTruthy();
  });

  it('the free one opens, a press on the reel skips to the weapon, and Equip puts it in the hand', () => {
    state({ equipment: { weapon: null } });
    render(<SoundProvider><CratePanel onClose={NOOP} /></SoundProvider>);
    fireEvent.click(screen.getByTestId('crate-open'));
    if (screen.queryByTestId('crate-lid')) fireEvent.click(screen.getByTestId('crate-lid'));
    fireEvent.click(screen.getByTestId('crate-reel'));
    const { weapon } = screen.getByTestId('crate-won').dataset;
    expect(useGameStore.getState().inventory.blocks[weapon], 'the weapon shown is not in the bag').toBe(1);
    fireEvent.click(screen.getByTestId('crate-equip'));
    expect(useGameStore.getState().equipment.weapon).toBe(weapon);
  });

  it('left while the reel turns, it says what it held; left after, it has said it already', () => {
    const news = vi.fn();
    for (const seen of [false, true]) {
      state({ equipment: { weapon: null }, addNotification: news });
      const page = render(<SoundProvider><CratePanel onClose={NOOP} /></SoundProvider>);
      fireEvent.click(screen.getByTestId('crate-open'));
      if (seen) { if (screen.queryByTestId('crate-lid')) fireEvent.click(screen.getByTestId('crate-lid')); fireEvent.click(screen.getByTestId('crate-reel')); }
      page.unmount();
      const [won] = Object.keys(useGameStore.getState().inventory.blocks).filter((k) => k !== CRATE);
      if (seen) expect(news).toHaveBeenCalledTimes(1);
      else expect(news).toHaveBeenCalledWith('crate.left', 'reward', { vars: { item: won }, each: true });
    }
  });

  it('the key that opened it skips on, for whoever plays by keys or a controller, and the weapon\'s own button is next under it', () => {
    state({ equipment: { weapon: null } });
    render(<SoundProvider><CratePanel onClose={NOOP} /></SoundProvider>);
    const press = () => act(() => document.activeElement.click());
    screen.getByTestId('crate-open').focus();
    press(); press();
    expect(document.activeElement).toBe(screen.getByTestId('crate-reel'));
    press();
    expect(document.activeElement).toBe(screen.getByTestId('crate-equip'));
  });

  it('a copy of a weapon whose giant takes no more is told as one to sell, not one for Mara', () => {
    const giants = CRATE_WEAPONS.map((w) => giantOf(w.name));
    state({ inventory: { blocks: Object.fromEntries(giants.map((g) => [g, 1])) }, equipment: { weapon: null }, weaponTemper: Object.fromEntries(giants.map((g) => [g, TEMPER_MAX])) });
    render(<SoundProvider><CratePanel onClose={NOOP} /></SoundProvider>);
    fireEvent.click(screen.getByTestId('crate-open'));
    if (screen.queryByTestId('crate-lid')) fireEvent.click(screen.getByTestId('crate-lid'));
    fireEvent.click(screen.getByTestId('crate-reel'));
    expect(forgeable(useGameStore.getState())).toEqual([]);
    expect(screen.getByTestId('crate-note').textContent).toMatch(/^You have 1\. Bram buys spares/);
  });
});

describe('the chest', () => {
  it('moves one at a press, a stack with the stack choice, and takes everything out again', () => {
    useGameStore.setState({ chests: new Map([['0_0_0', { inventory: {} }]]), inventory: { blocks: { stone: 9 } } });
    const close = vi.fn();
    render(<SoundProvider><ChestInventoryPanel coords="0_0_0" onClose={close} /></SoundProvider>);
    const bag = () => useGameStore.getState().inventory.blocks.stone ?? 0;
    const inBag = () => screen.getByTestId('chest-bag').querySelector('[data-item="stone"]');
    fireEvent.click(inBag());
    expect(bag()).toBe(8);
    fireEvent.click(screen.getByTestId('chest-stack'));
    fireEvent.click(inBag());
    expect(bag()).toBe(0);
    fireEvent.click(screen.getByTestId('chest-take-all'));
    expect(bag()).toBe(9);
    expect(close).not.toHaveBeenCalled();
    act(() => useGameStore.setState({ chests: new Map() }));
    expect(close, 'open on a chest a friend has broken').toHaveBeenCalled();
  });
});

describe('renaming a world', () => {
  it('changes the name in the list and in the save, and nothing else', () => {
    const save = { id: 'w1', name: 'Old', progression: { level: 7 }, game_state: {} };
    localStorage.setItem('crafty_world_save_w1', JSON.stringify(save));
    localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: 'w1', name: 'Old' }]));
    renameWorld('w1', 'Skyhold');
    expect(readWorld('w1').name).toBe('Skyhold');
    expect(readWorld('w1').progression).toEqual({ level: 7 });
    expect(listWorlds().find((w) => w.id === 'w1').name).toBe('Skyhold');
    // From the title, whose line under Continue says it.
    useGameStore.setState({ continueWorld: { id: 'w1', name: 'Skyhold', level: 7, savedAt: null } });
    render(<WorldManager onClose={NOOP} />);
    fireEvent.click(screen.getByTestId('world-rename-w1'));
    fireEvent.change(screen.getByTestId('world-rename-field'), { target: { value: 'Emberfall' } });
    fireEvent.click(screen.getByTestId('world-name-done'));
    expect([readWorld('w1').name, useGameStore.getState().continueWorld]).toEqual(['Emberfall', { id: 'w1', name: 'Emberfall', level: 7, savedAt: null }]);
    useGameStore.setState({ continueWorld: null });
  });
  it('a world is named without a letter typed, as a controller has to: the line begins with a name, and the die has another', () => {
    render(<WorldManager onClose={NOOP} />);
    fireEvent.click(screen.getByTestId('world-create-new'));
    const name = () => screen.getByTestId('world-name-field').value, first = name();
    fireEvent.click(screen.getByTestId('world-name-another'));
    expect([first.length > 3, name().length > 3, name() !== first, screen.getByTestId('world-name-done').disabled]).toEqual([true, true, true, false]);
  });
});

describe('the Worlds page', () => {
  const two = () => {
    localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: 'w1', name: 'Here' }, { id: 'w2', name: 'There' }]));
    for (const id of ['w1', 'w2']) localStorage.setItem(`crafty_world_save_${id}`, JSON.stringify({ id, progression: { level: 2 }, game_state: {} }));
  };
  const open = (gameStarted) => { cleanup(); useGameStore.setState({ _sessionWorldId: 'w1', gameStarted }); render(<WorldManager onClose={NOOP} />); };
  afterEach(() => { setNetRole('solo'); setFriends([]); useGameStore.setState({ _sessionWorldId: null, gameStarted: false }); });

  it('offers to save the world in play only once it is played: from the title a save made it the last one played', () => {
    two();
    open(false);
    expect(screen.queryByTestId('world-save')).toBeNull();
    open(true);
    expect(screen.getByTestId('world-save')).toBeTruthy();
  });

  it('tells a host that their friends go home before it leaves the world they are in, and nobody else', () => {
    two();
    const told = () => screen.queryByRole('alertdialog')?.textContent.includes('Your friends will go home');
    setNetRole('host');
    setFriends([{ id: 1, x: 0, y: 0, z: 0, alive: true }]);
    open(true);
    fireEvent.click(screen.getByTestId('world-load-w2'));
    expect(told(), 'Play').toBe(true);
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByTestId('world-delete-w2'));
    expect(told(), 'Delete, of a world nobody is in').toBe(false);
    fireEvent.click(screen.getByText('Keep it'));
    fireEvent.click(screen.getByTestId('world-delete-w1'));
    expect(told(), 'Delete, of the world they are in').toBe(true);
    setNetRole('solo');
    setFriends([]);
    open(true);
    fireEvent.click(screen.getByTestId('world-delete-w1'));
    expect(told(), 'alone').toBe(false);
  });
});

describe('deleting a world', () => {
  const put = (...ids) => ids.forEach((id, i) => writeWorld(id, { name: id, created_at: `2026-12-0${i + 1}T00:00:00Z`, is_owner: true }, buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 18, z: 0 } })));
  const remove = (id) => { fireEvent.click(screen.getByTestId(`world-delete-${id}`)); const yes = screen.queryByTestId(`world-delete-yes-${id}`); if (yes) fireEvent.click(yes); };
  beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); reloadPage.mockClear(); });
  afterEach(() => { net.home = null; useGameStore.setState(useGameStore.getInitialState(), true); });

  it('the one the title holds back is offered no more, and the title opens with the one that is left', () => {
    put('old', 'broken');
    useGameStore.setState({ bootHeld: { id: 'broken', name: 'broken', reason: 'stopped' } });
    render(<WorldManager onClose={NOOP} />);
    remove('broken');
    expect([listWorlds().map((w) => w.id), useGameStore.getState().bootHeld]).toEqual([['old'], null]);
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('on a visit the world the hero lives in stays, and says why; any other goes', () => {
    put('home', 'other');
    net.home = () => 'home';
    useGameStore.setState({ gameStarted: true });
    render(<WorldManager onClose={NOOP} />);
    remove('home');
    expect(screen.getByRole('status').textContent).toMatch(/Your hero lives in this world.*Go home first/);
    remove('other');
    expect(listWorlds().map((w) => w.id)).toEqual(['home']);
  });
});
