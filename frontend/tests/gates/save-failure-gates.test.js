// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore';
import { writeWorld } from '../../src/game/worldSaves.js';
import { buildSaveData } from '../../src/game/saveSchema.js';

const S = () => useGameStore.getState();
let failKeys = null; // a predicate on the storage key, or null for none
let notices = [];

const save = () => S().saveActiveWorld({ x: 1.5, y: 40, z: 2.5 });
const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');

beforeEach(() => {
  localStorage.clear();
  useGameStore.setState(useGameStore.getInitialState(), true);
  notices = [];
  useGameStore.setState({ addNotification: (...args) => notices.push(args), gameStarted: true });
  failKeys = null;
  const real = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
    if (failKeys && failKeys(String(k))) throw quota();
    return real.call(this, k, v);
  });
});
afterEach(() => { vi.restoreAllMocks(); });

const failed = () => notices.filter(([key]) => key === 'save.failed').length;

describe('a save whose write fails tells the player, once a run', () => {
  it('a full storage: the first failed save raises the notice, the next ones do not, a landed save ends the run', () => {
    expect(save(), 'SETUP: a save into empty storage did not land').toBe(true);
    // PRESENCE: the recorder sees nothing for a save that lands.
    expect(failed(), 'a save that landed raised the failure notice').toBe(0);
    failKeys = (k) => k.startsWith('crafty_world_save_');
    S().addCoins(5);
    expect(save(), 'SETUP: the stubbed quota did not fail the write').toBe(false);
    expect(failed(), 'a save that did not land said nothing').toBe(1);
    expect(notices.find(([key]) => key === 'save.failed')[1], 'the notice is not a warning').toBe('warning');
    save(); save();
    expect(failed(), 'every failed save raised its own notice: a toast every few seconds while the storage is full').toBe(1);
    failKeys = null;
    expect(save(), 'a save after the storage freed did not land').toBe(true);
    failKeys = (k) => k.startsWith('crafty_world_save_');
    save();
    expect(failed(), 'a failure after a landed save said nothing').toBe(2);
  });

  it('the blob lands and the index write fails: that save did not land either, and says so', () => {
    expect(save(), 'SETUP: a save into empty storage did not land').toBe(true);
    failKeys = (k) => k === 'crafty_world_saves';
    S().addCoins(5);
    expect(save(), 'a save whose index write failed reported success').toBe(false);
    expect(failed(), 'a save whose index write failed said nothing').toBe(1);
  });

  it('a full storage: the first failed save of a run reads the saves to make room, the ones after it read none', () => {
    // The player's own worlds under the autosave's placeholder name (nothing renames a slot the autosave made), each
    // holding something, so the prune must read every one of them to find that none is empty.
    for (let i = 0; i < 5; i++) {
      writeWorld(`local_real_${i}`, { name: `Save_${i}`, is_owner: true, created_at: '2026-10-01T00:00:00Z' },
        buildSaveData({ ...useGameStore.getInitialState(), level: 9, coins: 5 }, { position: { x: 0, y: 40, z: 0 } }));
    }
    expect(save(), 'SETUP: a save into empty storage did not land').toBe(true);
    let reads = 0; // reads of a world's save, counted at the storage
    const realGet = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (k) {
      if (String(k).startsWith('crafty_world_save_')) reads++;
      return realGet.call(this, k);
    });
    const readsOfOneSave = () => { reads = 0; save(); return reads; };
    failKeys = (k) => k.startsWith('crafty_world_save_');
    const run = [readsOfOneSave(), readsOfOneSave(), readsOfOneSave()];
    failKeys = null;
    expect(save(), 'SETUP: a save after the storage freed did not land').toBe(true);
    failKeys = (k) => k.startsWith('crafty_world_save_');
    const next = readsOfOneSave();
    // PRESENCE: the first failure of each run reads every placeholder-named save (the five and the tab's own).
    expect({ first: run[0], after: run.slice(1), nextRun: next }, 'a failed save re-read every save to make room, at every autosave')
      .toEqual({ first: 6, after: [0, 0], nextRun: 6 });
  });
});
