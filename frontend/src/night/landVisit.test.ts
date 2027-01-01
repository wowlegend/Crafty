// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';
import { buildSaveData } from '../game/saveSchema.ts';
import { bootWorld } from '../game/worldBoot.ts';
import * as saves from '../game/worldSaves.ts';
import { goToWorld } from '../game/worldSwitch.ts';
import { landWorlds, packWorlds } from '../game/worldCode.ts';
import { story } from '../game/road.ts';
import { net } from '../net/role.ts';
import { lawOf } from '../world/law.ts';
import { roomFor, visitLand } from './landVisit.ts';

vi.mock('../game/pageReload.ts', () => ({ reloadPage: () => {} }));

const S = () => useGameStore.getState(), AT = { x: -8, y: 12, z: 22 };
const stored = (id = 'local_a') => JSON.parse(localStorage.getItem(`crafty_world_save_${id}`)!);
/** What is the hero's in a save, and the hours at which it was written; all the rest is their world's. */
const worldOf = ({ progression: p, player_data, questState: _q, saved_at: _s, save_name: _n, ...rest }: ReturnType<typeof stored>) => ({ ...rest, stands: player_data.position, nights: [p.nightCount, p.lastRewardedNight, p.emberBuildDay, p.bloodTally, p.sevenHeld, p.skinHeld] });

/** The next page of this tab. */
function load() {
  useGameStore.setState(useGameStore.getInitialState(), true);
  story.away = null; net.save = null; net.home = null;
  const there = JSON.parse(sessionStorage.getItem('crafty.boot') ?? 'null')?.law ? visitLand() : false;
  const own = there ? null : bootWorld({ store: useGameStore, session: sessionStorage, saves } as Parameters<typeof bootWorld>[0]);
  S().markGameStarted();
  return { there, own };
}
/** A world lived in for a week: built, dug, with chests, shrines, missions and a boss half beaten. */
function home() {
  const first = useGameStore.getInitialState();
  saves.writeWorld('local_a', { name: 'Skyhold', created_at: '2026-12-25T00:00:00Z', is_owner: true, saved_at: '2026-12-26T00:00:00Z' }, buildSaveData({
    ...first, level: 9, coins: 40, nightCount: 7, lastRewardedNight: 6, hearthLit: true, hearthFlame: 0.6, isDay: true, gameTime: 700, questSpine: { index: 3 },
    worldBlocks: new Map([['3_12_4', 5], ['3_13_4', 5], ['9_8_9', 0]]), chests: new Map([['4_12_4', { inventory: { wood: 7 }, name: 'Wooden Chest' }]]),
    missions: { bell: { heard: true, seen: true, done: true } }, rewardedShrines: ['a'], reachedShrines: ['a', 'b'],
  } as never, { position: { x: 5, y: 14, z: 30 } }) as never);
  load();
  S().saveActiveWorld(AT);
}
const fly = (law?: string) => { const said = goToWorld({ world: 'local_a', on: true, ...(law && { law }) }); expect(said).toBeNull(); return load(); };

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); home(); });
afterEach(() => { story.away = null; net.save = null; net.home = null; });

describe('a flight to a land under a law, and home', () => {
  it('leaves the world at home as it was, to the block, and the hero as they were', () => {
    const before = stored();
    expect(fly('winter').there).toBe(true);
    expect([lawOf(S().worldSeed), S().worldBlocks.size, S().chests.size, S().level, S().coins, S().nightCount, story.told]).toEqual([1, 0, 0, 9, 40, 7, false].map((v, i) => (i ? v : 'winter')));
    expect(fly().own).toMatchObject({ kind: 'world', id: 'local_a', on: true });
    S().saveActiveWorld(AT);
    const after = stored();
    expect(worldOf(after)).toEqual(worldOf(before));
    const timeless = { saved_at: 0, save_name: '' }; // the name holds the second it was saved in
    expect({ ...after, ...timeless }).toEqual({ ...before, ...timeless });
    expect(saves.listWorlds().map((w) => [w.id, w.name])).toEqual([['local_a', 'Skyhold']]);
  });

  it('keeps what the hero won there and what was done to that land, and nothing of it at home', () => {
    const before = stored();
    fly('moon');
    S().addCoins(25);
    useGameStore.setState({ worldBlocks: new Map([['1_20_1', 3]]), chests: new Map([['2_20_2', { inventory: { iron: 2 }, name: 'Wooden Chest' }]]), hearthFlame: 0.2, nightCount: 9, gameWon: true, missions: { x: { done: true } } } as never);
    fly();
    expect([S().coins, S().nightCount, S().gameWon]).toEqual([65, 7, false]);
    S().saveActiveWorld(AT);
    expect(worldOf(stored())).toEqual(worldOf(before));
    expect(saves.landsOf('local_a')).toEqual(['moon']);
    fly('moon');
    expect([...S().worldBlocks], 'what they built there').toEqual([['1_20_1', 3]]);
    expect([S().coins, S().nightCount, S().chests.size]).toEqual([65, 9, 1]);
    fly('winter');
    expect([S().worldBlocks.size, lawOf(S().worldSeed)]).toEqual([0, 'winter']);
  });

  it('is home again after a page that was closed or loaded again there, with all that was won', () => {
    fly('deep');
    S().addCoins(10);
    S().saveActiveWorld(AT);
    expect(load().own).toEqual({ kind: 'world', id: 'local_a' });
    expect([S().coins, lawOf(S().worldSeed), S().worldBlocks.size]).toEqual([50, 'none', 3]);
  });

  it('a land that cannot be read, or loads no more, is made anew or left for home', () => {
    fly('ash'); fly();
    localStorage.setItem('crafty_land_local_a|ash', '{"half":');
    expect(fly('ash').there).toBe(true);
    fly();
    localStorage.setItem('crafty_land_local_a|ash', JSON.stringify({ world_data: { blocks: [] }, chests: [], nightCount: 0, game_state: { worldSeed: 5 } }));
    expect(fly('ash').there).toBe(true);
    expect(lawOf(S().worldSeed)).toBe('ash');
    fly();
    expect(goToWorld({ world: 'local_gone', law: 'ash' })).toBeNull();
    expect(load()).toMatchObject({ there: false, own: { id: 'local_a' } });
  });

  it('a hero whose land has no room is still saved, and is told, and does not leave what they put there unasked', () => {
    fly('caps');
    S().addCoins(5);
    const set = Storage.prototype.setItem, said = vi.fn();
    useGameStore.setState({ addNotification: said });
    Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith('crafty_land_')) throw new Error('full'); set.call(this, k, v); };
    try { expect(goToWorld({ world: 'local_a' })).toBe('save.failed'); expect(roomFor('local_a', 'ember')).toBe(false); } finally { Storage.prototype.setItem = set; }
    expect(stored().progression.coins ?? stored().player_data.coins).toBe(45);
    expect(said).toHaveBeenCalledWith('save.failed', 'warning');
  });

  it('comes along to another browser with what they built and put away there', async () => {
    vi.stubGlobal('Blob', class { of: BodyInit; constructor([of]: [BodyInit]) { this.of = of; } stream() { return new Response(this.of).body; } }); // jsdom's own cannot be streamed
    fly('moon');
    useGameStore.setState({ worldBlocks: new Map([['1_20_1', 3]]), chests: new Map([['2_20_2', { inventory: { diamond: 30 }, name: 'Wooden Chest' }]]) } as never);
    fly();
    const code = (await packWorlds(['local_a']))!;
    localStorage.clear(); sessionStorage.clear();
    expect(await landWorlds(code)).toEqual({ ids: ['local_a'], had: 0, full: 0 });
    load();
    fly('moon');
    expect([[...S().worldBlocks], [...S().chests.values()].map((c) => c.inventory)]).toEqual([[['1_20_1', 3]], [{ diamond: 30 }]]);
    vi.unstubAllGlobals();
  });

  it('is bare until something is done there, for the one that somebody built to take its place', () => {
    fly('moon');
    S().saveActiveWorld(AT);
    expect(saves.untouched(saves.readLand('local_a', 'moon') as never)).toBe(true);
    useGameStore.setState({ worldBlocks: new Map([['1_20_1', 0]]) });
    S().saveActiveWorld(AT);
    expect(saves.untouched(saves.readLand('local_a', 'moon') as never)).toBe(false);
  });

  it('goes with the world it belongs to', () => {
    fly('wind'); fly();
    saves.deleteWorldByHand('local_a');
    expect(Object.keys(localStorage).filter((k) => k.startsWith('crafty_land_'))).toEqual([]);
  });
});
