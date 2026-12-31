// @vitest-environment jsdom
// Which world a save is written to, which worlds are kept, and what a player hears when a save does not land. The real store, boot and saves; a visit
// is the store as a page begins with it, then the boot.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { bootWorld, writeBootNote } from '../../src/game/worldBoot.ts';
import * as worlds from '../../src/game/worldSaves.ts';
import { buildSaveData } from '../../src/game/saveSchema.ts';

const g = () => useGameStore.getState();
const AT = { x: 0, y: 40, z: 0 };
const fresh = () => useGameStore.setState(useGameStore.getInitialState(), true);
const save = () => { vi.advanceTimersByTime(60000); return g().saveActiveWorld(AT); };
const visit = (goingTo = null) => {
  sessionStorage.clear();
  fresh();
  if (goingTo) writeBootNote(sessionStorage, goingTo);
  bootWorld({ store: useGameStore, session: sessionStorage, saves: worlds });
  useGameStore.setState({ gameStarted: true });
};
const ids = () => worlds.listWorlds().map((w) => w.id);
const kept = (id) => worlds.readWorld(id)?.progression;
/** A world an earlier visit left, under the name a save gives it unless the player gave it one: a new world's state with `state` over it. */
const put = (id, state = {}, { name, ...more } = {}) => {
  vi.advanceTimersByTime(60000);
  const now = new Date();
  worlds.writeWorld(id, { name: name ?? `Save_${now.toLocaleString()}`, created_at: now.toISOString(), saved_at: now.toISOString(), is_owner: true },
    { ...buildSaveData({ ...useGameStore.getInitialState(), ...state }, { position: AT }), ...more });
};
/** The storage refuses what `refuses` says, by key and value. */
const { setItem } = Storage.prototype;
let refuses = () => false;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-31T09:00:00Z'));
  localStorage.clear();
  refuses = () => false;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(k, v) {
    if (this === localStorage && refuses(k, String(v))) throw new DOMException('no room', 'QuotaExceededError');
    return setItem.call(this, k, v);
  });
  visit();
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('a page writes only to the world it has opened or begun', () => {
  // The first save of a page that had loaded nothing once wrote a hero of level 1 over the world played the day before.
  it('a page that has opened none makes a new one, and saves there from then on', () => {
    put('yesterday', { level: 15, coins: 3150 });
    fresh();
    save();
    const own = g()._sessionWorldId;
    save();
    expect([kept('yesterday').level, kept(own).level, ids().sort()]).toEqual([15, 1, [own, 'yesterday'].sort()]);
  });

  it('one it has opened keeps its own name', () => {
    put('keep', { level: 4 }, { name: 'Skyhold Keep' });
    visit();
    g().addCoins(5);
    save();
    expect([worlds.listWorlds().map((w) => w.name), worlds.readWorld('keep').name, kept('keep').coins]).toEqual([['Skyhold Keep'], 'Skyhold Keep', 5]);
  });

  it('a save with no id of its own gets a new place, and one that breaks as it loads takes none', () => {
    put('a', { level: 15 });
    put('b', { level: 20 });
    g().loadWorldData({ ...worlds.readWorld('a'), id: 'a' });
    const broken = { ...worlds.readWorld('b'), id: 'b' };
    broken.progression = { ...broken.progression, get level() { throw new Error('unreadable'); } };
    expect(() => g().loadWorldData(broken)).toThrow();
    save();
    expect([g()._sessionWorldId, kept('a').level, kept('b').level]).toEqual(['a', 15, 20]);
    const { id: _, ...nameless } = buildSaveData({ ...useGameStore.getInitialState(), level: 3 }, { position: AT });
    g().loadWorldData(nameless);
    save();
    expect([kept('a').level, ids().length, kept(g()._sessionWorldId).level]).toEqual([15, 3, 3]);
  });

  // A new world was once written and never loaded, so the next save put the old one into its place.
  it('a new world begins with nothing of the one that was played, which stays as it was saved', () => {
    localStorage.setItem('crafty_onboarded', '1'); // they have lit a Hearth: a first one would be cold
    useGameStore.setState({ level: 12, coins: 4321, totalXP: 5000, binds: 2, gameWon: true, nightCount: 7, lastRewardedNight: 6, ember: 50, emberBuildDay: { night: 7, built: 30 },
      gameTime: 900, achievements: ['first_kill'], selectedBlock: 'diamond', worldBlocks: new Map([['1_2_3', 5]]), chests: new Map([['9_9_9', { inventory: {} }]]) });
    save();
    const old = g()._sessionWorldId;
    g().startNewWorld('new');
    // All of the save against that of a page that has played nothing, but for its date and its land.
    const all = (state) => { const s = buildSaveData(state, { position: AT }); return { ...s, save_name: 0, game_state: { ...s.game_state, worldSeed: 0 } }; };
    expect(all(g())).toEqual(all(useGameStore.getInitialState()));
    expect([g()._sessionWorldId, g().worldSeed === useGameStore.getInitialState().worldSeed]).toEqual(['new', false]);
    expect(kept(old)).toMatchObject({ level: 12, coins: 4321 });
  });

  it('of the chests a save holds, those that are chests load', () => {
    for (const [chests, there] of [[{}, []], [{ '5_40_5': { inventory: {} } }, []], [[1, 'x', ['5_40_5', { inventory: { stone: 2 } }], [null], ['6_40_6', { inventory: {} }, 'extra']], ['5_40_5']]]) {
      put('odd', { level: 9 }, { chests });
      visit();
      expect([g().bootHeld, g().level, [...g().chests.keys()]]).toEqual([null, 9, there]);
    }
  });
});

describe('of the worlds nobody named and nothing was earned in, the newest three are kept', () => {
  it('however many are begun; one with a name or anything earned in it is not touched', () => {
    put('real', { level: 15, totalXP: 9000, coins: 3150 });
    put('named', {}, { name: 'Skyhold Keep' });
    const begun = Array.from({ length: 20 }, (_, i) => {
      visit({ fresh: true });
      if (i === 9) g().addCoins(7);
      save();
      return g()._sessionWorldId;
    });
    const empty = begun.filter((_, i) => i !== 9);
    expect(ids().sort()).toEqual(['real', 'named', begun[9], ...empty.slice(-3)].sort());
    expect(empty.slice(0, -3).filter((id) => kept(id)), 'their saves went with them').toEqual([]);
  });

  it('a visit clears what earlier ones left, and goes on with the newest that is not empty, or the newest if all are', () => {
    put('real', { level: 15 });
    for (let i = 0; i < 9; i++) put(`empty-${i}`);
    visit();
    expect([ids().sort(), g()._sessionWorldId]).toEqual([['empty-6', 'empty-7', 'empty-8', 'real'], 'real']);
    put('named', {}, { name: 'Skyhold Keep' });
    put('newer');
    visit();
    expect(g()._sessionWorldId).toBe('named');
    localStorage.clear();
    put('a');
    put('b');
    visit();
    expect(g()._sessionWorldId).toBe('b');
  });

  it('one thing earned is enough', () => {
    const { inventory } = useGameStore.getInitialState(), bag = (more) => ({ inventory: { ...inventory, blocks: { ...inventory.blocks, ...more } } });
    const EARNED = {
      coins: { coins: 7 }, 'XP at level 1': { totalXP: 40, currentXP: 40 }, 'a level and no XP': { level: 3 }, 'a block edited': { worldBlocks: new Map([['3_40_0', 1]]) },
      'a chest': { chests: new Map([['3_40_0', { inventory: {} }]]) }, 'the win': { gameWon: true }, 'a claimed quest': { questState: { completedQuestIds: ['first_steps'] } },
      'a reached shrine': { reachedShrines: ['4_-3'] }, 'a catch': { fishBook: { carp: { n: 1, best: 31 } } }, 'an opened crate': { crates: { opened: 1, gift: false, rare: 1, legendary: 1, mythic: 1 } },
      'a thing picked up': bag({ diamond: 1 }), 'one more of what the bag starts with': bag({ 'Health Potion': 3 }), 'a creature at heel': { squad: ['wolf'] },
      'the pup': { pup: { name: null, stage: 1, wins: 0 } }, 'a mission begun': { missions: { tower: { bells: 1 } } }, 'the ship sailed': { ship: { x: 5, z: 9, yaw: 0 } },
      'something to travel with': { travelGear: { glider: true } },
    };
    const NOTHING = { 'a new world': {}, 'a potion drunk': bag({ 'Health Potion': 1 }) };
    const isKept = (state, more) => {
      localStorage.clear();
      put('one', state, more);
      for (let i = 0; i < 4; i++) put(`empty-${i}`);
      visit();
      expect(ids()).not.toContain('empty-0');
      return ids().includes('one') && g()._sessionWorldId === 'one';
    };
    expect(Object.keys(EARNED).filter((what) => !isKept(EARNED[what]))).toEqual([]);
    expect(isKept({}, { progression: undefined }), 'a save from before it told what was earned').toBe(true);
    expect(Object.keys(NOTHING).filter((what) => isKept(NOTHING[what]))).toEqual([]);
  });

  it('a list that cannot be written loses no world it names', () => {
    for (let i = 0; i < 5; i++) put(`empty-${i}`);
    refuses = (k) => k === 'crafty_world_saves';
    expect(worlds.pruneEmptySlots(null)).toEqual([]);
    expect([ids().length, ids().filter((id) => !kept(id))]).toEqual([5, []]);
  });
});

describe('a save that finds no room', () => {
  const told = () => g().addNotification.mock.calls.filter(([key]) => key === 'save.failed').map(([, kind]) => kind);
  const full = (k) => k.startsWith('crafty_world_save_');
  beforeEach(() => { useGameStore.setState({ addNotification: vi.fn() }); });

  it('gives up the empty worlds for it, all but its own, and says nothing', () => {
    put('real', { level: 15, coins: 3150 });
    for (let i = 0; i < 4; i++) put(`empty-${i}`);
    visit({ world: 'real' });
    const used = () => Object.keys(localStorage).reduce((n, k) => n + k.length + localStorage.getItem(k).length, 0), room = used() + 200;
    refuses = (k, v) => used() - (localStorage.getItem(k) === null ? 0 : k.length + localStorage.getItem(k).length) + k.length + v.length > room;
    useGameStore.setState({ addNotification: vi.fn(), coins: 3200, worldBlocks: new Map(Array.from({ length: 40 }, (_, i) => [`${i}_40_0`, 1])) });
    expect([save(), kept('real').coins, ids(), told()]).toEqual([true, 3200, ['real'], []]);
  });

  it('says so once, until one has landed again', () => {
    expect([save(), told()]).toEqual([true, []]);
    refuses = full;
    expect([save(), save(), save(), told()]).toEqual([false, false, false, ['warning']]);
    refuses = () => false;
    save();
    refuses = (k) => k === 'crafty_world_saves'; // the world is written and the list is not: it has not landed either
    expect([save(), told().length]).toEqual([false, 2]);
  });

  it('looks through the other worlds for room once, not at every save', () => {
    for (let i = 0; i < 5; i++) put(`Save_${i}`, { level: 9 });
    fresh();
    useGameStore.setState({ addNotification: vi.fn() });
    save();
    const { getItem } = Storage.prototype;
    let reads = 0;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function get(k) { if (full(k)) reads += 1; return getItem.call(this, k); });
    const read = () => { reads = 0; save(); return reads; };
    refuses = full;
    expect([read(), read()]).toEqual([6, 0]);
    refuses = () => false;
    save();
    refuses = full;
    expect(read()).toBe(6);
  });
});
