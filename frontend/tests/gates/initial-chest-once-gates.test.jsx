// @vitest-environment jsdom
//
// THE INITIAL CHEST RESPAWNS FOREVER — an unbounded loot and XP farm.
//
// `useTreasureChests`'s initial-chest effect is `useEffect(..., [chests.length])` with a body guarded by
// `chests.length === 0`. That reads as "spawn one chest at the start", and it is not: it is a reactive
// INVARIANT saying "there shall always be at least one chest", re-evaluated on every transition to zero.
//
// The board reaches zero routinely and by design — opening a chest schedules its removal ~5s later. So the
// loop is: open the only chest, take the loot and XP, wait five seconds, and a fresh chest spawns at a
// random angle 15 units away. Repeat indefinitely, without moving, without fighting anything.
//
// This is a BEHAVIOURAL gate: it renders the real hook against the real store and counts the chests that
// actually appear. The distinction matters here more than usual — the source line `chests.length === 0`
// looks like a guard AGAINST respawning, so any source-grep gate would read it as proof of the opposite.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useTreasureChests } from '../../src/drops/useTreasureChests.js';
import { buildSaveData } from '../../src/game/saveSchema.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { EVENTS, emit, on } from '../../src/game/eventBus.ts';
import { net, setNetRole } from '../../src/net/role.ts';
import { setFriends } from '../../src/net/players.ts';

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

  it('does NOT respawn after the player OPENS the only chest — the farm', () => {
    // Driven through the REAL sequence a player performs — openChest, then the hook's own 5s removal
    // timeout — rather than by poking state. The hook deliberately does not expose setChests, and using
    // the authentic path is what makes this a test of the feature instead of a test of a setter.
    const { result } = renderHook(() => useTreasureChests());
    const first = result.current.chests[0];
    expect(first, 'no chest to open — the control failed, so nothing below means anything').toBeDefined();

    act(() => { result.current.openChest(first.id); });
    act(() => { vi.advanceTimersByTime(5001); }); // the removal timeout fires; board -> 0

    expect(
      result.current.chests.length,
      'a chest respawned after the opened one was removed — open, loot, wait 5s, repeat, forever'
    ).toBe(0);
  });

  it('stays empty across THREE open-and-wait cycles, not merely the first', () => {
    // A fix that suppressed only the second spawn would pass the test above. If the board refills, this
    // loop keeps finding a chest to open and the count never settles at zero.
    const { result } = renderHook(() => useTreasureChests());
    for (let i = 0; i < 3; i++) {
      const c = result.current.chests[0];
      if (!c) break; // already empty and staying empty — the correct behaviour
      act(() => { result.current.openChest(c.id); });
      act(() => { vi.advanceTimersByTime(5001); });
    }
    expect(result.current.chests.length, 'the board refilled itself across repeated cycles').toBe(0);
  });

  it('does not respawn merely because time passes on an empty board', () => {
    const { result } = renderHook(() => useTreasureChests());
    const c = result.current.chests[0];
    act(() => { result.current.openChest(c.id); });
    act(() => { vi.advanceTimersByTime(5001); });
    act(() => { vi.advanceTimersByTime(20000); });
    expect(result.current.chests.length).toBe(0);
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
    expect(result.current.chests).toHaveLength(1);
  });
});
