// @vitest-environment jsdom
//
// THE INITIAL CHEST RESPAWNS FOREVER — an unbounded loot and XP farm.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useTreasureChests } from '../../src/drops/useTreasureChests.js';
import { buildSaveData } from '../../src/game/saveSchema.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { EVENTS, emit, on } from '../../src/game/eventBus.ts';
import { act as ask, net, setNetRole } from '../../src/net/role.ts';
import { me, setFriends } from '../../src/net/players.ts';
import { LED_ACTS } from '../../src/net/shared.ts';
import { GameMethods } from '../../src/GameMethods.ts';
import { bitesAt } from '../../src/drops/chestFind.ts';
import { watchFed } from '../../src/drops/swallowed.ts';
import { ecs } from '../../src/ecs/world.ts';

describe('the initial chest spawns ONCE per world, not once per empty board', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameStore.setState({
      firstChestOpened: false,
      playerPosition: { x: 0, y: 60, z: 0 },
      getMobGroundLevel: () => 64,
      addNotification: () => {},
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('spawns exactly one chest on mount — the positive control', () => {
    // DENOMINATOR / CONTROL first. Every assertion below is about a chest count NOT growing, and
    // "it did not grow" is indistinguishable from "the hook never span anything up" unless this passes.
    const { result } = renderHook(() => useTreasureChests());
    expect(result.current.chests.length).toBe(1);
  });

  it('does not come again once it is opened, however often that is waited for: the open one stands there, and goes once the player is far', () => {
    const { result } = renderHook(() => useTreasureChests()), shut = () => result.current.chests.filter((c) => !result.current.openedChestIds.has(c.id));
    act(() => { result.current.openChest(shut()[0].id); });
    act(() => { vi.advanceTimersByTime(20000); });
    expect(shut(), 'open, loot, wait, repeat, forever').toHaveLength(0);
    expect(useGameStore.getState().treasureChestsList).toHaveLength(0);
    expect(useGameStore.getState().chestsOpened, 'it is gone from under the lid').toHaveLength(1);
    useGameStore.setState({ playerPosition: { x: 90, y: 60, z: 0 } });
    act(() => { vi.advanceTimersByTime(4000); });
    expect(result.current.chests).toHaveLength(0);
  });

  it('waits on the next page while it is shut, and is not there again once it was opened', () => {
    const page = () => { cleanup(); useGameStore.getState().loadWorldData(JSON.parse(JSON.stringify(buildSaveData(useGameStore.getState())))); return renderHook(() => useTreasureChests()).result; };
    expect(page().current.chests.length).toBe(1);
    const it = page();
    act(() => { it.current.openChest(it.current.chests[0].id); });
    expect(page().current.chests.length, 'a reload is a free chest').toBe(0);
  });
});

describe('a chest comes only where a hero can stand beside it, for one that cannot be opened holds one of five places', () => {
  // Open sea of the first world for 64 m about, and dry land.
  const SEA = { x: -200, y: 30, z: 0 }, LAND = { x: 500, y: 65, z: 500 };
  const lying = (playerPosition, getMobGroundLevel, then) => {
    vi.useFakeTimers();
    useGameStore.setState({ firstChestOpened: true, playerPosition, getMobGroundLevel, addNotification: () => {} });
    const { result } = renderHook(() => useTreasureChests());
    act(() => { vi.advanceTimersByTime(181_000); });
    if (then) { useGameStore.setState({ getMobGroundLevel: then }); act(() => { vi.advanceTimersByTime(3100); }); }
    return result.current.chests.length;
  };
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('not on the bed of the sea, nor in a crown, known at once or when its ground is in', () => {
    const crown = (_x, _z, land) => (land ? 64 : 70);
    expect(lying(LAND, () => 64), 'SETUP: none comes on land either').toBeGreaterThan(2);
    cleanup();
    expect([lying(SEA, () => 12), lying(SEA, () => null), lying(LAND, crown), lying(LAND, () => null, crown)]).toEqual([0, 0, 0, 0]);
  });
});

describe('with a friend beside the player', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameStore.setState({ firstChestOpened: false, playerPosition: { x: 0, y: 65, z: 0 }, getMobGroundLevel: () => 64, addNotification: () => {}, treasureChestsList: [] });
    setFriends([{ id: 1, self: false, x: 3, y: 65, z: 0, alive: true }]);
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); setFriends([]); setNetRole('solo'); net.spawnsHere = null; });
  const placesOf = (r) => r.current.chests.map((c) => `${c.position[0]} ${c.position[2]}`);

  it('the host\'s chests are told of, again for whoever comes later', () => {
    setNetRole('host');
    useGameStore.setState({ playerPosition: { x: 500, y: 65, z: 500 } }); // out of the village, where one in a house is not put down
    const told = [], off = on(EVENTS.chestLies, (x, z) => told.push(`${x} ${z}`)), { result } = renderHook(() => useTreasureChests());
    for (let i = 0; i < 2; i++) act(() => { vi.advanceTimersByTime(30_100); });
    const [, first, second] = placesOf(result);
    expect(told).toEqual([first, first, second]);
    off();
  });

  it('one told of lies here too, once, and is opened here once; a guest beside the host puts down none', () => {
    setNetRole('guest', () => true);
    setFriends([{ id: 0, self: false, x: 3, y: 65, z: 0, alive: true }], 4);
    net.spawnsHere = () => false;
    const { result } = renderHook(() => useTreasureChests()), hear = () => act(() => { emit(EVENTS.chestLies, 20, -9, 0); });
    hear(); hear();
    expect(placesOf(result).filter((p) => p === '20 -9')).toHaveLength(1);
    act(() => { result.current.openChest(result.current.chests.find((c) => c.position[0] === 20).id); });
    act(() => { vi.advanceTimersByTime(65_000); });
    hear();
    expect(useGameStore.getState().treasureChestsList).toHaveLength(1);
  });
});

describe('a chest that is none', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); setNetRole('solo'); });
  const at = (from) => { for (let x = from; ; x++) if (bitesAt(x, 0, 42)) return x; };
  const asleep = (nightCount, from = 100) => {
    const x = at(from), spawnMob = vi.fn();
    useGameStore.setState({ worldSeed: 42, nightCount, firstChestOpened: true, playerPosition: { x: x - 2, y: 52, z: 0 }, getMobGroundLevel: () => 51, addNotification: () => {}, spawnMob, fightSize: 0 });
    Object.assign(me(), { x: x - 2, y: 65, z: 0 });
    const { result } = renderHook(() => useTreasureChests());
    act(() => { emit(EVENTS.chestLies, x, 0, -1); });
    return { x, result, spawnMob, one: () => useGameStore.getState().treasureChestsList.find((c) => c.position[0] === x) };
  };
  it('wakes at the hand that opens it, once, and pays nothing; and at a blade that comes its way, not at one that goes the other', () => {
    const { x, one, spawnMob } = asleep(3);
    expect(one()).toMatchObject({ kind: 'gold', bites: 'lockjaw' });
    GameMethods.pour = vi.fn();
    act(() => { GameMethods.strikeChest(x - 2, 0, -Math.PI / 2); });
    expect(one(), 'struck by a blow at something behind the player').toBeDefined();
    act(() => { GameMethods.strikeChest(x - 2, 0, Math.PI / 2); });
    expect(one()).toBeUndefined();
    expect(spawnMob).toHaveBeenCalledTimes(1);
    expect(spawnMob.mock.calls[0][2]).toBe('lockjaw');
    expect(GameMethods.pour).not.toHaveBeenCalled();
  });
  it('is none on a friend\'s board either once somebody woke it, however far it has run since, and it pays each who sees it fall one gold chest', () => {
    const { x, one, spawnMob } = asleep(3, 130), look = (n) => { for (let i = 0; i < n; i++) { act(() => { vi.advanceTimersByTime(200); }); watchFed(); } };
    let mob = null;
    spawnMob.mockImplementation((mx, mz, type) => { mob = ecs.add({ id: 77, isMob: true, type, health: 100, maxHealth: 100, position: new THREE.Vector3(mx, 52, mz) }); return 77; });
    GameMethods.pour = vi.fn(() => []);
    act(() => { ask('drops.wake', { x, y: 52, z: 0, struck: false }, { id: 1, x: x + 1, y: 52, z: 0 }); });
    expect(one(), 'it lies there still, and is nothing').toBeUndefined();
    mob.position.x += 9;
    look(20);
    expect(GameMethods.pour).not.toHaveBeenCalled();
    Object.assign(mob, { health: 1, beatenUntil: 1e12 });
    look(60);
    ecs.remove(mob);
    look(2);
    expect(GameMethods.pour.mock.calls.map(([kind]) => kind)).toEqual(['gold']);
  });
  it('is a chest like any other in a world\'s first night', () => { expect(asleep(1).one().bites).toBeUndefined(); });
  it('is a chest like any other in a world a server leads for strangers, which hears of none that wakes', () => {
    setNetRole('guest', () => true, LED_ACTS);
    const { one } = asleep(5);
    GameMethods.pour = vi.fn(() => []);
    expect(one().bites).toBeUndefined();
    act(() => { useGameStore.getState().openNearbyChest(); });
    expect(GameMethods.pour).toHaveBeenCalledTimes(1);
  });
});
