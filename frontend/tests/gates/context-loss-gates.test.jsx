// @vitest-environment jsdom
import { CARVED, DEFAULT_WORLD_SEED, STACKED } from '../../src/world/worldSeed.ts';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore';
import { STRINGS } from '../../src/i18n/strings.js';
import { writeWorld } from '../../src/game/worldSaves.js';
import { ContextLossPanel } from '../../src/ui/ContextLossPanel.jsx';
import { recoverFromContextLoss, onDeviceLost } from '../../src/game/contextRecovery.js';
import { graphicsLostAt } from '../../src/render/quality.js';
import { bootWorld, takeBootNote, BOOT_ATTEMPT_KEY, BOOT_NOTE_KEY } from '../../src/game/worldBoot.js';
import { listWorlds, readWorld } from '../../src/game/worldSaves.js';
import { resolveResumeSpawn, RESUME_PROBE_MAX_SEC, SPAWN_PROBE_MAX_SEC } from '../../src/game/spawnPlacement.js';
import { voxelIndex } from '../../src/world/chunkLayout.js';
import { DEEP_FLOOR } from '../../src/world/oceanProfile.js';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  useGameStore.setState({ graphicsLost: false });
});
afterEach(cleanup);

describe('the panel is derived from the store flag', () => {
  it('hidden while the context is fine; shown, with the localised copy, once it is lost', () => {
    render(<ContextLossPanel reload={() => {}} />);
    expect(screen.queryByTestId('context-loss-panel'), 'the panel showed with a healthy context').toBeNull();
    useGameStore.setState({ graphicsLost: true });
    cleanup();
    render(<ContextLossPanel reload={() => {}} />);
    const panel = screen.getByTestId('context-loss-panel');
    expect(panel.textContent).toContain(STRINGS.en['ui.contextLost']);
    expect(STRINGS.en['ui.contextLost']).toBe('Your device reset the graphics. Resume saves your world and brings it back.');
    expect(STRINGS['zh-CN']['ui.contextLost']).not.toBe(STRINGS.en['ui.contextLost']);
  });

  it('a tap saves the world where the player stands, leaves the note naming it, then reloads', () => {
    const order = [];
    const save = vi.fn(() => { order.push('save'); useGameStore.setState({ _sessionWorldId: 'local_abc' }); });
    useGameStore.setState({
      graphicsLost: true,
      gameStarted: true,
      _sessionWorldId: null,
      saveActiveWorld: save,
      playerRigidBodyRef: { current: { translation: () => ({ x: 4, y: 52, z: -7 }) } },
    });
    const reload = vi.fn(() => order.push(`reload:${window.sessionStorage.getItem(BOOT_NOTE_KEY)}`));
    render(<ContextLossPanel reload={reload} />);
    fireEvent.click(screen.getByTestId('context-loss-resume'));
    expect(save).toHaveBeenCalledWith({ x: 4, y: 52, z: -7 });
    expect(order, 'the reload must come after the save, with the note already written').toEqual(['save', 'reload:{"world":"local_abc"}']);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('the note resumes the world at boot, once', () => {
  const saves = { listWorlds, readWorld };
  it('a reload after a recovery loads the noted world, and only once: the next load of the tab is a plain visit', () => {
    writeWorld('local_resume', { name: 'Skyhold', created_at: 'x', is_owner: true }, { id: 'local_resume', player_data: { level: 7 } });
    writeWorld('local_newer', { name: 'Newer', created_at: 'x', is_owner: true }, { id: 'local_newer', player_data: { level: 2 } });
    window.sessionStorage.setItem(BOOT_NOTE_KEY, JSON.stringify({ world: 'local_resume' }));
    const load = vi.fn();
    useGameStore.setState({ loadWorldData: load });
    bootWorld({ store: useGameStore, session: window.sessionStorage, saves });
    expect(load, 'the boot did not resume the world').toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0][0].id, 'the boot loaded another world than the note names').toBe('local_resume');
    expect(window.sessionStorage.getItem(BOOT_NOTE_KEY), 'the note survived its use').toBeNull();
    bootWorld({ store: useGameStore, session: window.sessionStorage, saves });
    expect(load.mock.calls.map((c) => c[0].id), 'a second load of the tab followed the note again').toEqual(['local_resume', 'local_newer']);
    useGameStore.setState({ loadWorldData: realLoadWorldData });
  });

  it('a note naming a world that no longer exists falls back to the plain visit, and is still cleared', () => {
    const s = memoryStorage();
    s.setItem(BOOT_NOTE_KEY, JSON.stringify({ world: 'gone' }));
    writeWorld('local_kept', { name: 'Kept', created_at: 'x', is_owner: true }, { id: 'local_kept' });
    const load = vi.fn();
    useGameStore.setState({ loadWorldData: load });
    expect(bootWorld({ store: useGameStore, session: s, saves })).toEqual({ kind: 'world', id: 'local_kept' });
    expect(s.getItem(BOOT_NOTE_KEY)).toBeNull();
    expect(takeBootNote(s), 'a cleared note read back').toBeNull();
    useGameStore.setState({ loadWorldData: realLoadWorldData });
  });

  it('storage that throws (private mode) does not stop the recovery reload', () => {
    const reload = vi.fn();
    const throwing = { setItem: () => { throw new Error('denied'); } };
    const st = { saveActiveWorld: vi.fn(), playerPosition: { x: 1, y: 2, z: 3 }, _sessionWorldId: 'w', gameStarted: true };
    recoverFromContextLoss({ getState: () => st, storage: throwing, reload });
    expect(st.saveActiveWorld).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

/** A LOSS ON THE TITLE SAVES NOTHING: before Start there is no world in play, and a save there once minted a slot from the title's untouched state. */
describe('a loss before Start only reloads', () => {
  it('before Start: no save, and the note brings the tab back to what its title showed', () => {
    const s = memoryStorage();
    const st = { saveActiveWorld: vi.fn(), playerPosition: { x: 1, y: 2, z: 3 }, _sessionWorldId: null, gameStarted: false };
    const reload = vi.fn();
    expect(recoverFromContextLoss({ getState: () => st, storage: s, reload })).toBeNull();
    expect(st.saveActiveWorld, 'a loss on the title saved a world nobody played').not.toHaveBeenCalled();
    expect(JSON.parse(s.getItem(BOOT_NOTE_KEY)), 'a new world\'s title came back as another world').toEqual({ fresh: true });
    expect(reload, 'the graphics were never recovered').toHaveBeenCalledTimes(1);
    const loaded = { ...st, _sessionWorldId: 'w_title' };
    expect(recoverFromContextLoss({ getState: () => loaded, storage: s, reload })).toBe('w_title');
    expect(loaded.saveActiveWorld, 'a loss on the title saved a world nobody played').not.toHaveBeenCalled();
    expect(JSON.parse(s.getItem(BOOT_NOTE_KEY)), 'the title\'s loaded world was not noted').toEqual({ world: 'w_title' });
    // A title that says a world did not finish starting: the next plain visit says so again.
    recoverFromContextLoss({ getState: () => ({ ...st, bootHeld: { id: 'local_kept', name: 'Kept', reason: 'stopped' } }), storage: s, reload });
    writeWorld('local_kept', { name: 'Kept', created_at: 'x', is_owner: true }, { id: 'local_kept' });
    s.setItem(BOOT_ATTEMPT_KEY, JSON.stringify({ world: 'local_kept', broke: true }));
    expect(bootWorld({ store: useGameStore, session: s, saves: { listWorlds, readWorld } }), 'the held world is named nowhere any more').toEqual({ kind: 'held', id: 'local_kept' });
    // Presence: the same call in play does save (the instrument sees the save it is asserting absent above).
    const played = { ...st, gameStarted: true, _sessionWorldId: 'w' };
    recoverFromContextLoss({ getState: () => played, storage: s, reload });
    expect(played.saveActiveWorld).toHaveBeenCalledTimes(1);
  });
});

const realLoadWorldData = useGameStore.getState().loadWorldData;
const editedSave = () => ({
  id: 'local_edits',
  player_data: { position: { x: 24.5, y: 61.2, z: -20.5 } },
  world_data: { blocks: [['26_70_-18', 3]] },
});
// x 26 -> chunk 1, local 10; z -18 -> chunk -2, local 14 (CHUNK_SIZE 16, floor division): every axis non-zero and distinct.
const EDIT = [1, -2, voxelIndex(10, 70, 14), 3];

describe('block edits loaded before the world mounted reach the terrain worker when it is published', () => {
  beforeEach(() => {
    useGameStore.setState({ loadWorldData: realLoadWorldData, terrainWorker: null, _worldEditsPending: false, playerRigidBodyRef: null, worldBlocks: new Map() });
  });

  it('no worker at load: nothing is sent then; the publish sends the save\'s edits, once', () => {
    useGameStore.getState().loadWorldData(editedSave());
    expect(useGameStore.getState().worldBlocks.get('26_70_-18'), 'SETUP: the save\'s edit is not in the store').toBe(3);
    const worker = { postMessage: vi.fn() };
    useGameStore.getState().setTerrainWorker(worker);
    expect(useGameStore.getState().terrainWorker).toBe(worker);
    expect(worker.postMessage, 'the published worker was never sent the edits loaded before it existed').toHaveBeenCalledTimes(1);
    // The save holds no seed, so the world it loads is seed 12345, its mountains carved and rocks in its seas (world/worldSeed.js).
    expect(worker.postMessage.mock.calls[0][0]).toEqual({ type: 'load_modifications', payload: { modifications: [EDIT], seed: DEFAULT_WORLD_SEED + CARVED + STACKED, ring: useGameStore.getInitialState().ringAt, shut: [] } });
    // A remount publishes again: the worker already holds these edits, so nothing is resent.
    const again = { postMessage: vi.fn() };
    useGameStore.getState().setTerrainWorker(null);
    useGameStore.getState().setTerrainWorker(again);
    expect(again.postMessage, 'the edits were delivered twice').not.toHaveBeenCalled();
  });

  it('a live worker at load gets the edits at once, and a later publish does not resend them', () => {
    const worker = { postMessage: vi.fn() };
    useGameStore.getState().setTerrainWorker(worker);
    expect(worker.postMessage, 'a publish with nothing pending sent something').not.toHaveBeenCalled();
    useGameStore.getState().loadWorldData(editedSave());
    expect(worker.postMessage.mock.calls.map((c) => c[0])).toEqual([{ type: 'load_modifications', payload: { modifications: [EDIT], seed: DEFAULT_WORLD_SEED + CARVED + STACKED, ring: useGameStore.getInitialState().ringAt, shut: [] } }]);
    const next = { postMessage: vi.fn() };
    useGameStore.getState().setTerrainWorker(next);
    expect(next.postMessage).not.toHaveBeenCalled();
  });
});

describe('the resumed save spawns the player where they stood', () => {
  const saved = { x: 24.5, y: 61.2, z: -20.5 };
  it('holds there while the column has no collider, counting toward a bounded wait', () => {
    for (const probe of [null, undefined, NaN]) {
      expect(resolveResumeSpawn(saved, probe, 0), `probe ${probe}`).toEqual({ place: null, hold: true });
    }
  });
  it('once the column loads, places the body at the SAVED position — the probe is proof of colliders, not a height', () => {
    // 75: the probe hits a roof above where the player stood. The saved y is where they were.
    expect(resolveResumeSpawn(saved, 75, 12)).toEqual({ place: saved, hold: false });
    expect(resolveResumeSpawn(saved, 58.5, 0)).toEqual({ place: saved, hold: false });
    // The deep ocean's seabed (world/oceanProfile.js, 6 to 10) lies under the origin spawn's probe floor of 15: a column
    // answered there is loaded all the same (a save made swimming was held 600 frames, then reset to the origin).
    const swimming = { x: 300.5, y: 20, z: 0.5 };
    for (const seabed of [DEEP_FLOOR, DEEP_FLOOR + 4, 15]) {
      expect(resolveResumeSpawn(swimming, seabed, 0), `seabed ${seabed}`).toEqual({ place: swimming, hold: false });
    }
  });
  it('gives up for the origin spawn when the column never loads, or the save is unusable', () => {
    expect(resolveResumeSpawn(saved, null, RESUME_PROBE_MAX_SEC - 1 / 120, 1 / 120)).toEqual({ place: null, hold: false });
    expect(resolveResumeSpawn(saved, null, RESUME_PROBE_MAX_SEC - 2 / 120, 1 / 120)).toEqual({ place: null, hold: true });
    expect(RESUME_PROBE_MAX_SEC).toBeGreaterThan(SPAWN_PROBE_MAX_SEC);
    for (const bad of [null, { x: NaN, y: 60, z: 1 }, { x: 1, y: 0.5, z: 3 } /* under the world's floor (game/spawnPlacement.js isVoidFall) */, { x: 1, y: 60 }]) {
      expect(resolveResumeSpawn(bad, 70, 0), JSON.stringify(bad)).toEqual({ place: null, hold: false });
    }
  });
  it('the boot\'s load hands the save\'s position to the spawn; a boot with nothing saved leaves none', () => {
    const saves = { listWorlds, readWorld };
    useGameStore.setState({ resumeSpawn: null, loadWorldData: realLoadWorldData, terrainWorker: null });
    expect(bootWorld({ store: useGameStore, session: window.sessionStorage, saves }).kind, 'SETUP: an empty disk loaded something').toBe('none');
    expect(useGameStore.getState().resumeSpawn, 'nothing saved, yet a resume position').toBeNull();
    writeWorld('local_edits', { name: 'Edits', created_at: 'x', is_owner: true }, editedSave());
    window.sessionStorage.setItem(BOOT_NOTE_KEY, JSON.stringify({ world: 'local_edits' }));
    expect(bootWorld({ store: useGameStore, session: window.sessionStorage, saves }).kind, 'SETUP: the boot did not resume the world').toBe('world');
    expect(useGameStore.getState().resumeSpawn, 'the resumed save will spawn on the origin column').toEqual(saved);
    useGameStore.setState({ resumeSpawn: null, worldReloading: false });
  });
});

describe('a lost WebGPU device comes back without a press', () => {
  // A renderer that draws once in every frame it is asked for.
  const drawing = () => { const gl = { isWebGPURenderer: true, info: { render: { calls: 0 } } }; return { gl, raf: (fn) => { gl.info.render.calls += 1; queueMicrotask(fn); } }; };
  const doc = () => ({ pointerLockElement: {}, exitPointerLock: vi.fn() });
  const { getState } = useGameStore;

  it('holds the world while it opens, then goes on a tier lighter with the mouse still in the game', async () => {
    getState().setQualityTier('high');
    const { gl, raf } = drawing(), d = doc();
    let seen;
    const back = await onDeviceLost({ gl, raf, doc: d, now: () => 1e6, getState, reopen: async () => {
      const { graphicsLost, graphicsReturning } = getState();
      seen = { graphicsLost, graphicsReturning };
      cleanup();
      render(<ContextLossPanel reload={() => {}} />);
      expect(screen.getByTestId('graphics-returning').querySelector('button'), 'a wait that asks for a press').toBeNull();
      return true;
    } });
    expect(back).toBe(true);
    expect(seen).toEqual({ graphicsLost: true, graphicsReturning: true });
    expect(getState()).toMatchObject({ graphicsLost: false, graphicsReturning: false, qualityTier: 'med' });
    expect(gl.info.render.calls, 'the world showed before it was drawn').toBeGreaterThan(10);
    expect(d.exitPointerLock).not.toHaveBeenCalled();
  });

  it('offers the panel when the device goes again at once, and when none opens', async () => {
    const { gl, raf } = drawing(), d = doc(), reopen = vi.fn(async () => true);
    expect(await onDeviceLost({ gl, raf, doc: d, now: () => 1e6 + 5000, getState, reopen })).toBe(false);
    expect(reopen, 'a device lost seconds ago was opened again').not.toHaveBeenCalled();
    expect(d.exitPointerLock).toHaveBeenCalled();
    getState().setGraphicsLost(false);
    expect(await onDeviceLost({ gl, raf, doc: doc(), now: () => 9e6, getState, reopen: async () => false })).toBe(false);
    expect(getState()).toMatchObject({ graphicsLost: true, graphicsReturning: false });
  });

  it('changes nothing when the card went because the player looked at another app, however often, and one lost in front of them still counts', async () => {
    window.sessionStorage.clear();
    getState().setQualityTier('high');
    const { gl, raf } = drawing();
    const lose = (seconds, away, reopen = async () => true) => onDeviceLost({ gl, raf, away, doc: doc(), now: () => 12e6 + seconds * 1000, getState, reopen });
    const goesOn = { graphicsLost: false, graphicsReturning: false };
    expect([await lose(0, true), await lose(10, true), await lose(20, true)]).toEqual([true, true, true]);
    expect(getState()).toMatchObject({ ...goesOn, qualityTier: 'high' });
    expect(graphicsLostAt(), 'the next page would open plainer').toBeNull();
    // In front of the player, and they look away before it is back: it is opened once more, after the first, and is a step lighter for the one.
    let first;
    const heavy = lose(30, false, () => new Promise((opened) => { first = opened; })), second = vi.fn(async () => true), away = lose(31, true, second);
    await Promise.resolve();
    expect(second, 'two at once work on the one renderer').not.toHaveBeenCalled();
    first(true);
    expect([await heavy, await away]).toEqual([false, true]);
    expect(getState()).toMatchObject({ ...goesOn, qualityTier: 'med' });
    expect(graphicsLostAt()).toBe('high');
    expect([await lose(50, true), await lose(60, false)], 'a device that cannot hold the game goes round and round').toEqual([true, false]);
    expect(graphicsLostAt()).toBe('med');
  });

  it('offers the panel when the new device goes before the world is drawn again', async () => {
    const { gl } = drawing();
    let opened;
    const settling = new Promise((r) => { opened = r; });
    // It opens and never draws: the first loss is still waiting for frames when the second comes.
    void onDeviceLost({ gl, raf: () => {}, doc: doc(), now: () => 20e6, getState, reopen: async () => { opened(); return true; } });
    await settling;
    await Promise.resolve();
    expect(getState().graphicsReturning).toBe(true);
    expect(await onDeviceLost({ gl, raf: () => {}, doc: doc(), now: () => 20e6 + 900, getState, reopen: vi.fn() })).toBe(false);
    expect(getState(), 'the panel waits for good, with nothing to press').toMatchObject({ graphicsLost: true, graphicsReturning: false });
  });

  it('counts the minute from when the picture was there, on a machine that takes long to bring it, and a device that goes while it comes does not go round', async () => {
    const { gl } = drawing(); let at = 40e6;
    const slow = (fn) => { gl.info.render.calls += 1; at += 300; queueMicrotask(fn); }, lose = (how = {}) => onDeviceLost({ gl, raf: slow, doc: doc(), now: () => at, getState, reopen: async () => { at += 50_000; return true; }, ...how });
    const from = at; expect(await lose()).toBe(true);
    at = from + 50_000 + 61_000; // a minute since it opened, and less since it was seen
    expect(await lose()).toBe(false);
    at += 1e6;
    const first = lose({ raf: () => {} }); // it opens, and is gone before a frame of it was drawn
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(await lose()).toBe(false);
    void first;
  });
});
