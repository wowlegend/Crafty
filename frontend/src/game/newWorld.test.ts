// @vitest-environment jsdom
import { CARVED, FROZEN, SPRINGS, STACKED, TERRACED } from '../world/worldSeed.ts';

const TODAY = CARVED + SPRINGS + STACKED + FROZEN + TERRACED;
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { bootWorld } from './worldBoot.js';
import { listWorlds, readWorld, writeWorld } from './worldSaves.js';
import { buildSaveData } from './saveSchema.js';
import { givenName, keptName, nextName, startWorld } from './newWorld.ts';

const reload = vi.hoisted(() => vi.fn());
vi.mock('./pageReload.js', () => ({ reloadPage: reload }));

const S = () => useGameStore.getState();
const boot = () => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  return bootWorld({ store: useGameStore as never, session: sessionStorage, saves: { listWorlds, readWorld } });
};

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); reload.mockClear();
  // A finished world in play, in a slot of its own, on a land of its own.
  useGameStore.setState({ ...useGameStore.getInitialState(), gameStarted: true, level: 17, coins: 900, worldSeed: 777 + TODAY, gameWon: true, _sessionWorldId: 'won' }, true);
  writeWorld('won', { name: 'Skyhold', created_at: '2026-12-01T00:00:00Z', is_owner: true }, buildSaveData(S()));
});
afterEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); vi.restoreAllMocks(); });

describe('a new world beside the one that was won', () => {
  it('is day one in the land asked for, and the won world is saved and listed', () => {
    useGameStore.setState({ coins: 950 }); // earned since the last autosave
    expect(startWorld({ name: 'Skyhold', seed: 777 + TODAY, keep: 'Skyhold' })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(listWorlds().map((w) => w.name).sort()).toEqual(['Skyhold', 'Skyhold II']);
    expect(readWorld('won')!.progression).toMatchObject({ level: 17, coins: 950 });

    const id = listWorlds().find((w) => w.name === 'Skyhold II')!.id;
    expect(boot()).toEqual({ kind: 'fresh', id });
    expect({ seed: S().worldSeed, level: S().level, coins: S().coins, won: S().gameWon, night: S().nightCount, slot: S()._sessionWorldId })
      .toEqual({ seed: 777 + TODAY, level: 1, coins: 0, won: false, night: 0, slot: id });
  });

  it('keeps its land through a refresh before it was ever played', () => {
    startWorld({ name: 'A New Land', seed: 4001 + TODAY, keep: 'Skyhold' });
    boot();
    const id = S()._sessionWorldId;
    sessionStorage.setItem('crafty.boot', JSON.stringify({ world: id })); // the note a page leaves as it goes (leaveTabNote)
    boot();
    expect(S().worldSeed).toBe(4001 + TODAY);
  });

  it('is the same land again also where the old one was never carved', () => {
    startWorld({ name: 'Skyhold', seed: 777, landKept: true, keep: 'Skyhold' });
    boot();
    expect(S()).toMatchObject({ worldSeed: 777, landKept: true });
  });

  it('has a cold Hearth for a player who never lit one, and a lit one for who has', () => {
    const fresh = () => { sessionStorage.setItem('crafty.boot', JSON.stringify({ fresh: true })); boot(); return S().hearthLit; };
    expect(fresh()).toBe(false);
    localStorage.setItem('crafty_onboarded', '1'); // night/kindle.ts
    expect(fresh()).toBe(true);
  });

  it('is not made, and leaves no slot behind, when the browser will not store it', () => {
    const set = Storage.prototype.setItem;
    const refuse = (what: RegExp) => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) { if (what.test(k)) throw new Error('full'); set.call(this, k, v); });
    for (const what of [/crafty\.boot/, /crafty_world_save_local/, /crafty_world_save_won/]) {
      const spy = refuse(what);
      expect(startWorld({ name: 'A New Land', seed: 5, keep: 'Skyhold' }), String(what)).toBe(false);
      spy.mockRestore();
      expect(listWorlds().map((w) => w.id), String(what)).toEqual(['won']);
    }
    expect(reload).not.toHaveBeenCalled();
  });

  it('takes the next numeral of a name that is taken', () => {
    expect(nextName('Skyhold', [])).toBe('Skyhold');
    expect(nextName('Skyhold', ['Skyhold'])).toBe('Skyhold II');
    expect(nextName('Skyhold II', ['Skyhold', 'Skyhold II'])).toBe('Skyhold III');
    expect(nextName('A', ['A', ...Array.from({ length: 9 }, (_, i) => `A ${['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][i]}`)])).toBe('A 11');
  });

  it('keeps the name its player gave, though it ends in a number of its own', () => {
    expect(['Area 51', 'Henry VIII', 'Skyhold II'].map((name) => nextName(name, ['Skyhold']))).toEqual(['Area 51', 'Henry VIII', 'Skyhold II']);
    expect(['Area 51', 'Skyhold 2', 'Henry VIII', 'Louis XIV', 'Vitamin'].map((name) => nextName(name, [name]))).toEqual(['Area 52', 'Skyhold 3', 'Henry IX', 'Louis XIV II', 'Vitamin II']);
  });

  it('leaves a world its player never named under a name they can find again, and theirs alone', () => {
    expect([givenName(), keptName('The Won Frontier')]).toEqual(['Skyhold', 'Skyhold']);
    writeWorld('won', { name: 'Save_12/23/2026, 6:00:00 AM', is_owner: true }, buildSaveData(S()));
    expect([givenName(), keptName('The Won Frontier')]).toEqual([null, 'The Won Frontier']);
    expect(startWorld({ name: 'A New Land', seed: 5, keep: keptName('The Won Frontier') })).toBe(true);
    expect(listWorlds().map((w) => w.name).sort()).toEqual(['A New Land', 'The Won Frontier']);
  });
});
