// @vitest-environment jsdom
// What a player finds when they come back, refresh, or go to another of their worlds: their own world, as they left it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { closeBrowser, drop, freshBrowser, later, leave, listed, manageWorlds, note, onDisk, open, put, saved, tab, wait } from '../_support/page.jsx';
import { STRINGS } from '../../src/i18n/strings.ts';
import { COUNTER_STRINGS } from '../../src/i18n/counterStrings.ts';
import PRE_CUT from '../fixtures/pre-cut-save.json';

const press = (id) => fireEvent.click(screen.getByTestId(id));
const shows = (id) => screen.queryByTestId(id) !== null;
const says = (line) => screen.queryAllByText(line).length > 0;
const DAY = 24 * 60;

beforeEach(freshBrowser);
afterEach(closeBrowser);

describe('who comes back', () => {
  it('finds their world under Continue, by its level and when it was played, and plays on in it', async () => {
    let g = await open();
    expect(shows('title-continue'), 'a first visit').toBe(false);
    press('title-start');
    act(() => { g().grantXP(27000, 'test'); g().addCoins(3400); g().setWorldBlocks(new Map([['1_40_0', 3], ['2_40_0', 3]])); });
    saved();
    const [{ id }] = listed();
    for (let visit = 0; visit < 2; visit++) {
      leave();
      sessionStorage.clear(); // a new tab, not a refresh
      later(DAY);
      g = await open();
      const about = screen.getByTestId('title-continue-meta').textContent, disk = JSON.stringify(onDisk(id));
      expect(about).toMatch(/15.*played (yesterday|\d+ (hours?|days?) ago)/);
      expect(about, 'the name of a file').not.toContain('Save_');
      expect(shows('title-new-world')).toBe(true);
      saved();
      expect(JSON.stringify(onDisk(id)), 'the title saves nothing').toBe(disk);
      press('title-continue');
      expect([g().gameStarted, g().level, g().coins, g().worldBlocks.size]).toEqual([true, 15, 3400 + visit, 2]);
      act(() => { g().addCoins(1); });
      saved();
      expect([listed().map((w) => w.id), onDisk(id).progression.coins]).toEqual([[id], 3401 + visit]);
    }
  }, 60000);

  it('can begin a new world beside the old, which is kept; the one played last is the one to continue', async () => {
    await put('old', { level: 15, coins: 3400 });
    let g = await open();
    press('title-new-world');
    expect(tab.reloads).toEqual([{ fresh: true }]);
    leave();
    g = await open();
    expect([shows('title-continue'), g().level, g().coins, g().playerHealth, g().mana]).toEqual([false, 1, 0, g().maxHealth, g().maxMana]);
    press('title-start');
    act(() => { g().addCoins(7); });
    saved();
    expect(onDisk('old').progression).toMatchObject({ level: 15, coins: 3400 });
    const { id } = listed().find((w) => w.id !== 'old');
    leave();
    sessionStorage.clear();
    g = await open();
    expect([g().continueWorld.id, g().coins]).toEqual([id, 7]);
  }, 60000);

  it('is not offered an empty world over the one they earned', async () => {
    await put('real', { level: 15, totalXP: 60000, coins: 3400 });
    await put('empty-a');
    await put('empty-b');
    expect((await open())().continueWorld.id).toBe('real');
  }, 30000);

  it('is told what the load changed, once they are in play to read it', async () => {
    const { writeWorld } = await import('../../src/game/worldSaves.ts');
    writeWorld(PRE_CUT.id, { name: 'Pre-cut', created_at: '2026-10-01T00:00:00Z', is_owner: true }, structuredClone(PRE_CUT));
    const g = await open();
    expect(g().continueWorld.id).toBe(PRE_CUT.id);
    await act(async () => { g().setIsSpawnChunkLoaded(true); g().markGameStarted(); (await import('../../src/input/inputState.ts')).setActive(true); });
    await act(async () => { tab.store.setState({ worldDrawn: true }); }); // no line is told over the waking picture
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect((await import('../../src/ui/useNotices.ts')).useShownNotices.getState().notices.map((n) => n.key)).toContainEqual(expect.stringMatching(/powersNew/));
  }, 30000);
});

describe('a refresh in the middle of play', () => {
  /** A world of level 5, continued and played past the first seconds, in which nothing hurts. */
  const play = async (player = {}, position = { x: 61.5, y: 40, z: -44.5 }) => {
    await put('keep', { level: 5, coins: 40 }, { player, position });
    const g = await open();
    press('title-continue');
    saved();
    return g;
  };
  const vitals = (g) => [g().playerHealth, g().mana];
  const full = (g) => [g().maxHealth, g().maxMana];

  it('heals nobody and gives no mana back, however often, down to none at all', async () => {
    let g = await play();
    expect(vitals(g)).toEqual(full(g));
    act(() => { g().damagePlayer(60, 'test'); g().useMana(g().mana); });
    const left = vitals(g);
    expect([left[0] < g().maxHealth, left[1]]).toEqual([true, 0]);
    for (let i = 0; i < 2; i++) { leave(); g = await open(); expect(vitals(g)).toEqual(left); }
    act(() => { g().healPlayer(9999); });
    press('title-continue');
    act(() => { g().addCoins(1); });
    saved();
    expect('health' in onDisk('keep').player_data, 'a wound that has healed').toBe(false);
  }, 30000);

  it.each([[{ health: 99999, mana: 99999 }], [{ health: 0, mana: 'x' }]])('a save that says %o loads full, and no fuller', async (player) => {
    const g = await play(player);
    expect(vitals(g)).toEqual(full(g));
  }, 30000);

  it.each(['beforeunload', 'pagehide'])('a page that hears nothing after %s has saved what was earned a moment before', async (heard) => {
    const g = await play();
    act(() => { g().addCoins(7); window.dispatchEvent(new Event(heard)); });
    expect(onDisk('keep').progression.coins).toBe(47);
  }, 30000);

  it('on the death screen is the respawn: at the start, whole, and the death counted, once', async () => {
    let g = await play();
    act(() => { g().useMana(40); g().damagePlayer(99999, 'test'); });
    expect(g().isAlive).toBe(false);
    leave();
    g = await open();
    expect([g().isAlive, ...vitals(g), g().resumeSpawn, g().questState.stats.deaths]).toEqual([true, ...full(g), null, 1]);
    press('title-continue');
    saved();
    act(() => { g().damagePlayer(99999, 'test'); });
    saved();
    expect([onDisk('keep').player_data.position, onDisk('keep').questState.stats.deaths], 'saved while dead').toEqual([undefined, 2]);
    act(() => { g().respawn(); g().onPlayerDeath(); g().addCoins(1); });
    saved();
    expect([!!onDisk('keep').player_data.position, onDisk('keep').questState.stats.deaths]).toEqual([true, 2]);
  }, 30000);
});

describe('a refresh goes on with the world this tab was in', () => {
  const REAL = 'real';
  /** The title's New World, over a world with something earned in it, begun and not yet saved. */
  const beginNew = async () => {
    await put(REAL, { coins: 50 });
    await open();
    press('title-new-world');
    leave(); // the switch's own note stays
    const g = await open();
    expect([g()._sessionWorldId, g().coins]).toEqual([null, 0]);
    press('title-start');
    act(() => { g().setGameTime((t) => t + 1); }); // a moment of play, nothing earned
    return g;
  };

  it('a new one with nothing in it too, twice over and past the clearing of empty worlds; a new tab goes to the one that was earned', async () => {
    let g = await beginNew();
    saved();
    const id = g()._sessionWorldId;
    for (let i = 0; i < 4; i++) await put(`other-tab-${i}`);
    leave();
    expect(note()).toEqual({ world: id, left: true });
    for (let i = 0; i < 2; i++) {
      g = await open();
      expect([g()._sessionWorldId, g().continueWorld.id]).toEqual([id, id]);
      leave();
    }
    expect(listed().map((w) => w.id), 'the oldest of the empty ones went').not.toContain('other-tab-0');
    sessionStorage.clear();
    g = await open();
    expect(g()._sessionWorldId).toBe(REAL);
  }, 30000);

  it('where the browser says only that the page is hidden, what was not yet saved is saved first', async () => {
    await beginNew();
    leave({ beforeunload: false });
    const g = await open();
    expect([typeof g()._sessionWorldId, g()._sessionWorldId === REAL]).toEqual(['string', false]);
  }, 30000);

  it('but not into a world that twice never came as far as a frame: that one is held on the title', async () => {
    await put(REAL, { coins: 50 });
    for (const at of [{ world: REAL, left: true }, null]) {
      await open({ runs: false });
      leave();
      expect(note()).toEqual(at);
    }
    expect((await open())().bootHeld).toMatchObject({ id: REAL, reason: 'stopped' });
  }, 30000);

  it('nor does a title with no world leave a note, or a page kept alive for the way back', async () => {
    await open();
    await put('later', { coins: 9 }); // by another tab
    leave();
    expect(note()).toBeNull();
    const g = await open();
    expect(g()._sessionWorldId).toBe('later');
    press('title-continue');
    leave({ kept: true });
    expect(note()).toBeNull();
  }, 30000);
});

describe('a page that the phone ended while somebody played', () => {
  const paused = () => shows('resume-overlay'), inPlay = () => sessionStorage.getItem('crafty.inPlay');
  const shown = () => act(() => { tab.store.setState({ isSpawnChunkLoaded: true, worldDrawn: true }); });
  /** `keep` goes on, over an older `other`, and has been saved in play. */
  const play = async () => {
    localStorage.setItem('crafty_onboarded', '1');
    await put('other', { coins: 50 });
    await put('keep', { coins: 10 }, { position: { x: 61.5, y: 40, z: -44.5 } });
    const g = await open();
    press('title-continue');
    act(() => { g().addCoins(5); });
    saved();
    return g;
  };
  /** Another page of the tab, and whether it is in play with nobody having pressed. */
  const next = async (how) => { const g = await open(how); shown(); return [g().gameStarted, shows('title-screen'), paused(), g()._sessionWorldId]; };

  it('goes on in the same place, held still until it is touched, with no title before it', async () => {
    let g = await play();
    act(() => { g().addCoins(1); }); // not saved yet as it goes
    drop();
    g = await open();
    expect([g().gameStarted, shows('title-screen'), shows('world-waking'), paused()], 'while the world wakes').toEqual([true, false, true, false]);
    shown();
    expect([shows('world-waking'), paused(), says(STRINGS.en['ui.paused']), g().coins, g().resumeSpawn]).toEqual([false, true, true, 16, { x: 61.5, y: 40, z: -44.5 }]);
    const { isWorldFrozenNow } = await import('../../src/game/worldClock.ts'), at = g().gameTime;
    saved();
    expect([isWorldFrozenNow(), g().gameTime], 'something moved before they were there').toEqual([true, at]);
  }, 30000);

  it('goes on in a new world with nothing in it too, and not in the older one that was earned', async () => {
    localStorage.setItem('crafty_onboarded', '1');
    await put('real', { coins: 50 });
    await open();
    press('title-new-world');
    leave();
    const g = await open();
    press('title-start');
    shown();
    const seed = g().worldSeed;
    drop();
    expect(await next()).toEqual([true, false, true, expect.not.stringMatching('real')]);
    expect(tab.store.getState().worldSeed, 'another land').toBe(seed);
  }, 30000);

  it('comes back as it was from behind another app, and a step lighter when it was ended before the player\'s eyes', async () => {
    await play();
    act(() => { tab.store.setState({ qualityTier: 'med' }); });
    drop();
    expect((await next())[0]).toBe(true);
    expect(sessionStorage.getItem('crafty_graphics_lost_at')).toBeNull();
    act(() => { tab.store.setState({ qualityTier: 'med' }); document.dispatchEvent(new Event('visibilitychange')); });
    drop({ away: false });
    expect((await next())[0]).toBe(true);
    expect([sessionStorage.getItem('crafty_graphics_lost_at'), tab.store.getState().qualityTier]).toEqual(['med', 'low']);
  }, 30000);

  it('twice in five minutes, and then the title has it; later on it goes on again', async () => {
    await play();
    drop();
    for (const goesOn of [true, true, false]) {
      expect(await next()).toEqual([goesOn, !goesOn, goesOn, 'keep']);
      if (goesOn) drop({ away: false }); // before anything of it was saved
    }
    press('title-continue');
    saved();
    later(6);
    drop();
    expect((await next())[0]).toBe(true);
  }, 30000);

  it('is one like any other for whoever comes back after half an hour, refreshed it, or closed it', async () => {
    await play();
    drop();
    later(31);
    expect(await next()).toEqual([false, true, false, 'keep']);
    press('title-continue');
    saved();
    leave();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange')); // which a browser says of a page after it has said that it goes
    vi.restoreAllMocks();
    expect([inPlay(), await next()]).toEqual([null, [false, true, false, 'keep']]);
  }, 30000);

  it.each([
    ['deleted in another tab', () => { localStorage.removeItem('crafty_world_save_keep'); localStorage.setItem('crafty_world_saves', JSON.stringify(listed().filter((w) => w.id !== 'keep'))); }, 'other'],
    ['that can no longer be read', () => localStorage.setItem('crafty_world_save_keep', '{"game_state":'), 'other'],
    ['saved by a newer game, on another device', () => { document.head.innerHTML = '<meta name="build" content="abc 2026-10-31T00:00:00Z">'; localStorage.setItem('crafty_world_save_keep', JSON.stringify({ ...onDisk('keep'), built: '2026-11-01T00:00:00Z', somethingNew: { a: 1 } })); }, null],
    ['named in a note that nobody can read', () => sessionStorage.setItem('crafty.inPlay', '{"page":7'), 'keep'],
    ['left by a version that knew nothing of this', () => { sessionStorage.clear(); sessionStorage.setItem('crafty.boot', '{"world":"other","left":true}'); }, 'other'],
  ])('leaves the title to a world %s', async (_, happens, world) => {
    await play();
    drop();
    happens();
    const got = await next();
    expect(got.slice(0, 3)).toEqual([false, true, false]);
    document.head.innerHTML = '';
    expect([got[3], tab.store.getState().bootHeld?.reason]).toEqual([world, world ? undefined : 'newer']);
  }, 30000);

  it('is not brought back into a world that breaks: that one is held on the title', async () => {
    await play();
    drop();
    for (let i = 0; i < 2; i++) { await open({ runs: false }); drop({ away: false }); }
    const g = await open();
    expect([g().gameStarted, g().bootHeld?.id]).toEqual([false, 'keep']);
  }, 30000);

  it('a tab copied from one that still plays has the title', async () => {
    await play();
    drop();
    const { answerForNote } = await import('../../src/net/copiedTab.ts'), { page } = JSON.parse(inPlay()), stop = answerForNote(() => page);
    try { expect(await next()).toEqual([false, true, false, 'keep']); } finally { stop(); }
  }, 30000);

  it('nor beside another tab that plays the same world: one of them would write over the other', async () => {
    await play();
    drop();
    const { answerForNote } = await import('../../src/net/copiedTab.ts'), stop = answerForNote(() => 'a page of its own', () => 'world keep');
    try { expect(await next()).toEqual([false, true, false, 'keep']); } finally { stop(); }
  }, 30000);

  it('left long ago, a new world with nothing in it gives way to the one they earned, and says nothing of the graphics', async () => {
    localStorage.setItem('crafty_onboarded', '1');
    await put('real', { coins: 50 });
    sessionStorage.setItem('crafty.inPlay', JSON.stringify({ page: 'a', world: null, at: Date.now() - 3 * 86400_000, away: false, opened: false, tier: 'high' }));
    expect(await next()).toEqual([false, true, false, 'real']);
    expect(sessionStorage.getItem('crafty_graphics_lost_at')).toBeNull();
  }, 30000);

  it('has its first safe seconds when the player is back, and not behind the pause', async () => {
    await play();
    drop();
    await next();
    later(1);
    press('resume-button');
    expect(Date.now() - tab.store.getState()._spawnTime).toBeLessThan(5000);
  }, 30000);

  it('a new player who was ended in the opening film sees it from its start; one who had seen it goes on at the cold Hearth', async () => {
    const g = await open();
    press('title-start');
    shown();
    drop();
    expect([g().hearthLit, (await next())[0]]).toEqual([false, false]);
    press('title-continue');
    act(() => { tab.store.setState({ opened: true }); });
    saved();
    drop();
    expect([(await next()).slice(0, 3), tab.store.getState().opened]).toEqual([[true, false, true], true]);
  }, 30000);

  it('a night that was held is held on, at its own hour', async () => {
    history.replaceState(null, '', '/?hold');
    try {
      await open();
      press('title-start');
      shown();
      saved();
      const { vigil, gameTime, _sessionWorldId } = tab.store.getState();
      drop();
      expect([await next(), location.search]).toEqual([[true, false, true, _sessionWorldId], '?hold']);
      expect(tab.store.getState()).toMatchObject({ vigil, gameTime });
    } finally { history.replaceState(null, '', '/'); }
  }, 30000);

  it('an invite in the address comes first', async () => {
    await play();
    drop();
    history.replaceState(null, '', '/?join=CDF234');
    try {
      const g = await open({ until: () => shows('join-screen') });
      expect([inPlay(), g().gameStarted]).toEqual([null, false]);
    } finally { history.replaceState(null, '', '/'); }
  }, 30000);
});

it('a page in the background keeps no clock and writes nothing, or its saves would be newer than those of the tab in front', async () => {
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true }); // nothing pauses play when a tablet's tab is switched
  let visibility = 'visible', writes = 0;
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  const turn = (to) => act(() => { visibility = to; writes = 0; document.dispatchEvent(new Event('visibilitychange')); });
  const { setItem } = Storage.prototype;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(k, v) { if (k.startsWith('crafty_world_save_')) writes += 1; return setItem.call(this, k, v); });
  try {
    await put('keep', { coins: 10 });
    const g = await open(), { setActive } = await import('../../src/input/inputState.ts');
    press('title-continue');
    act(() => { tab.store.setState({ isSpawnChunkLoaded: true, worldDrawn: true }); });
    const from = g().gameTime;
    saved();
    expect([g().gameTime > from, writes > 0]).toEqual([true, true]);
    saved();
    act(() => { g().addCoins(5); });
    const at = g().gameTime;
    turn('hidden');
    expect([writes, onDisk('keep').progression.coins], 'what was waiting is written as it goes').toEqual([1, 15]);
    act(() => { g().addCoins(3); });
    wait(60000);
    expect([g().gameTime, writes]).toEqual([at, 1]);
    act(() => setActive(false)); // paused, so that the clock changes nothing
    turn('visible');
    saved();
    expect([g().gameTime, onDisk('keep').progression.coins]).toEqual([at, 18]);
    act(() => setActive(true));
    wait(2200);
    expect(g().gameTime).toBeGreaterThan(at);
  } finally { delete document.visibilityState; delete navigator.maxTouchPoints; }
}, 30000);

describe('from the World Manager', () => {
  let refused = false, full = false;
  /** `played` continued, five coins richer than its save, with the World Manager open over it. */
  const play = async () => {
    await put('other', { coins: 50 }, { name: 'Other Vale' });
    await put('played', { coins: 100 }, { name: 'Played Keep' });
    const g = await open();
    press('title-continue');
    act(() => { g().addCoins(5); });
    await manageWorlds();
    return g;
  };
  const create = async (name) => {
    press('world-create-new');
    await act(async () => { await Promise.resolve(); });
    fireEvent.change(screen.getByTestId('world-name-field'), { target: { value: name } });
    press('world-name-done');
    await act(async () => { await Promise.resolve(); });
  };
  const names = () => listed().map((w) => w.name).sort();
  const saves = () => Object.keys(localStorage).filter((k) => k.startsWith('crafty_world_save_')).length;
  beforeEach(() => {
    refused = full = false;
    const { setItem } = Storage.prototype;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(k, v) {
      if (refused && this === window.sessionStorage) throw new DOMException('no', 'SecurityError');
      if (full && k.startsWith('crafty_world_save_')) throw new DOMException('no room', 'QuotaExceededError');
      return setItem.call(this, k, v);
    });
  });

  it('Load opens the world it names, Create the one it made', async () => {
    await play();
    press('world-load-other');
    await create('Probe Keep');
    expect(tab.reloads).toEqual([{ world: 'other' }, { fresh: true, world: listed().find((w) => w.name === 'Probe Keep').id }]);
  }, 30000);

  // The reload would open the world just left.
  it('neither goes where the browser takes no note, which is said, and nothing has changed', async () => {
    const g = await play();
    refused = true;
    press('world-load-other');
    await create('Probe Keep');
    expect([tab.reloads, says(STRINGS.en['save.switchRefused']), names(), saves()]).toEqual([[], true, ['Other Vale', 'Played Keep'], 2]);
    saved();
    expect([g()._sessionWorldId, onDisk('played').progression.coins]).toEqual(['played', 105]);
  }, 30000);

  it('nor from a world that cannot be saved: what was played would be lost', async () => {
    const g = await play();
    full = true;
    press('world-load-other');
    expect([tab.reloads, g().coins, says(STRINGS.en['save.failed'])]).toEqual([[], 105, true]);
    await create('Probe Keep');
    expect([tab.reloads, says(COUNTER_STRINGS.en['worlds.saveFailed']), names()]).toEqual([[], true, ['Other Vale', 'Played Keep']]);
    full = false;
    press('world-load-other');
    expect([tab.reloads.length, onDisk('played').progression.coins]).toEqual([1, 105]);
  }, 30000);

  it('a world deleted while it is played stays deleted, and the page goes to one that is left', async () => {
    await play();
    press('world-delete-played');
    expect(names(), 'it asks first').toContain('Played Keep');
    press('world-delete-yes-played');
    expect(tab.reloads).toEqual([null]);
    leave();
    saved();
    expect([names(), onDisk('played'), note()]).toEqual([['Other Vale'], null, null]);
    expect((await open())()._sessionWorldId).toBe('other');
  }, 30000);

  it('deleting another leaves the one that is played as it is', async () => {
    await play();
    press('world-delete-other');
    press('world-delete-yes-other');
    saved();
    expect([tab.reloads, names(), onDisk('played').progression.coins]).toEqual([[], ['Played Keep'], 105]);
  }, 30000);

  it('the title\'s New World says so too; lost graphics and a world saved by another tab reload all the same', async () => {
    await put('played', { coins: 100 });
    const g = await open();
    refused = true;
    press('title-new-world');
    expect([tab.reloads, says(STRINGS.en['save.switchRefused'])]).toEqual([[], true]);
    press('title-continue');
    const { recoverFromContextLoss } = await import('../../src/game/contextRecovery.ts');
    const reload = vi.fn();
    recoverFromContextLoss({ getState: g, storage: window.sessionStorage, reload });
    expect(reload).toHaveBeenCalledOnce();
    later(30);
    await put('played', { coins: 900 });
    act(() => { window.dispatchEvent(new Event('storage')); });
    press('slot-conflict-reload');
    expect(tab.reloads).toHaveLength(1);
  }, 30000);
});
