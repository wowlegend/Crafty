// @vitest-environment jsdom
//
// EVERY GAMEPLAY TIMER HOLDS WHILE THE WORLD IS HELD.
//
// The frame-driven world stops through worldDelta (game/worldClock.js), but a good part of the game advances on
// setInterval ticks and wall-clock throttles that no frame scale reaches: the spawner, the dragon's arrival poll, the
// quest chests and the shrine quest, mana regeneration. Each one now asks the world clock before it acts. This drives
// each through its real hook or component against the real store and input gate. Two things hold the world, and every
// case runs under each, because a site that asked only about one of them would pass a suite that drove only that one:
//   - a pause, the way a player pauses: play is running, then the input gate goes dead after mount (ESC, a panel, the
//     touch Pause all land there);
//   - a hitstop, the freeze a heavy blow starts (store hitstopUntil), with the input gate live throughout.
// Each case first shows the timer working while play runs, so "nothing happened while held" cannot be a timer that
// never armed, and then shows it working again on release, so the hold cannot be a timer the hold tore down.
//
// It also holds hunger's deletion: nothing costs health over a session long enough to have starved the player before
// (100 hunger at 0.1 per 5 s ran out after 83.3 minutes).
//
// Mutation-Proof: in commit trailers, not here (DECISIONS 2026-10-28 15c).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, cleanup, act } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { setActive } from '../../src/input/inputState.js';
import { exitCaptureMode } from '../../src/devtest/captureMode.js';
import { tickWorldClock } from '../../src/game/worldClock.js';
import { nearestLandmark } from '../../src/world/shrines.js';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { BOSS_BASE_LEVEL, bossTierStats } from '../../src/game/bossTier.js';
import { ecs, mobsQuery } from '../../src/ecs/world.js';

const frameLoops = vi.hoisted(() => []);
vi.mock('@react-three/fiber', () => ({
  useFrame: (cb) => { frameLoops.push(cb); },
  useThree: () => ({ camera: { position: { x: 0, y: 60, z: 0 } } }),
}));

const play = () => { useGameStore.setState({ gameStarted: true, isAlive: true }); setActive(true); };
const advance = (ms) => act(() => { vi.advanceTimersByTime(ms); });
// A hitstop that has not ended: its end is past any time the fake clock reaches.
const HOLDS = [
  { name: 'a pause', hold: () => setActive(false), release: play },
  { name: 'a hitstop', hold: () => useGameStore.setState({ hitstopUntil: Number.MAX_SAFE_INTEGER, hitstopStart: 0 }),
    release: () => useGameStore.setState({ hitstopUntil: 0, hitstopStart: 0 }) },
];

beforeEach(() => {
  vi.useFakeTimers();
  exitCaptureMode();
  useGameStore.setState({ hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0, addNotification: () => {} });
  play();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setActive(false);
  useGameStore.setState({ gameStarted: false });
});

describe.each(HOLDS)('held by $name', ({ hold, release }) => {
  describe('the quest chests and the shrine quest', () => {
    // The nearest shrine to the origin, read from the live landmark hash rather than retyped.
    const shrine = nearestLandmark(0, 0);
    beforeEach(() => useGameStore.setState({ getMobGroundLevel: () => 64, reachedShrines: [] }));

    it('the periodic chest spawner adds none while held, and adds again on release', async () => {
      useGameStore.setState({ playerPosition: { x: shrine.worldX + 200, y: 60, z: shrine.worldZ + 200 } });
      const { useTreasureChests } = await import('../../src/QuestSystem.jsx');
      const { result } = renderHook(() => useTreasureChests());
      const start = result.current.chests.length;
      advance(31000);
      const running = result.current.chests.length;
      expect(running, 'the spawner never ran in play — nothing below is meaningful').toBeGreaterThan(start);
      hold();
      advance(91000);
      expect(result.current.chests.length, 'chests spawned while the world was held').toBe(running);
      release();
      advance(31000);
      expect(result.current.chests.length, 'the spawner did not run again after the release').toBeGreaterThan(running);
    });

    it('the shrine reward chest waits for the release', async () => {
      useGameStore.setState({ playerPosition: { x: shrine.worldX, y: 60, z: shrine.worldZ } });
      const { useTreasureChests } = await import('../../src/QuestSystem.jsx');
      const { result } = renderHook(() => useTreasureChests());
      hold();
      advance(9100);
      const shrineChests = () => result.current.chests.filter((c) => c.shrine).length;
      expect(shrineChests(), 'the shrine chest spawned while the world was held').toBe(0);
      release();
      advance(3100);
      expect(shrineChests(), 'the shrine chest never spawned after the release').toBe(1);
    });

    it('reaching a shrine does not count while held, and counts on release', async () => {
      useGameStore.setState({ playerPosition: { x: shrine.worldX, y: 60, z: shrine.worldZ } });
      const { useQuestSystem } = await import('../../src/QuestSystem.jsx');
      renderHook(() => useQuestSystem());
      hold();
      advance(9100);
      expect(useGameStore.getState().reachedShrines, 'the shrine counted as reached while the world was held').toEqual([]);
      release();
      advance(3100);
      expect(useGameStore.getState().reachedShrines, 'the shrine never counted after the release').toHaveLength(1);
    });
  });

  describe('the spawner', () => {
    beforeEach(() => {
      frameLoops.length = 0;
      ecs.clear?.();
      useGameStore.setState({ isDay: true, nightCount: 0, getMobFloor: null, getMobGroundLevel: () => 64 });
    });
    const mobs = () => [...mobsQuery].length;

    it('the opening spawn waits for the release', async () => {
      useGameStore.setState({ getGeneratedChunks: () => new Set(['0_0']), isSpawnChunkLoaded: true });
      const { SpawnerSystem } = await import('../../src/systems/SpawnerSystem.jsx');
      render(<SpawnerSystem />);
      hold();
      advance(2000);
      expect(mobs(), 'mobs spawned while the world was held').toBe(0);
      release();
      advance(600);
      expect(mobs(), 'the opening spawn never came after the release').toBeGreaterThan(0);
    });

    it('the per-frame spawner adds none on a frozen frame, and adds on the next live one', async () => {
      // isSpawnChunkLoaded false keeps the opening spawn out, so only the per-frame spawner can add a mob.
      const ring = ['2_0', '0_2', '-3_0', '0_-3', '2_2', '-3_-3'];
      useGameStore.setState({ getGeneratedChunks: () => new Set(ring), isSpawnChunkLoaded: false });
      const { SpawnerSystem } = await import('../../src/systems/SpawnerSystem.jsx');
      render(<SpawnerSystem />);
      expect(frameLoops.length, 'SpawnerSystem registered no frame loop').toBeGreaterThan(0);
      const loop = frameLoops[frameLoops.length - 1];
      const frame = () => { advance(1100); tickWorldClock(); loop(); };
      hold();
      frame();
      frame();
      expect(mobs(), 'the per-frame spawner added mobs on a frozen frame').toBe(0);
      release();
      frame();
      expect(mobs(), 'the per-frame spawner added nothing after the release').toBeGreaterThan(0);
    });
  });

  describe('the dragon', () => {
    it('standing at the lair while held does not wake it; the release does', async () => {
      const lair = blightHeartSite();
      useGameStore.setState({
        playerPosition: { x: lair.x, y: 40, z: lair.z }, gameWon: false, isCaptureMode: false, getMobGroundLevel: null,
        bossHealth: bossTierStats(0).health, bossActive: false, bossDefeated: false, bossTier: 0, bossKillNight: 0,
      });
      const { useBossSystem } = await import('../../src/world/bossSystem.js');
      renderHook(() => useBossSystem(BOSS_BASE_LEVEL));
      hold();
      advance(4600);
      expect(useGameStore.getState().bossActive, 'the dragon woke while the world was held').toBe(false);
      release();
      advance(1600);
      expect(useGameStore.getState().bossActive, 'the dragon never woke after the release').toBe(true);
    });
  });
});

// A player's element zone lives a fixed time of WORLD. R3F's clock runs through a pause and a hitstop, so a hold longer
// than a zone's life must not end it: the zone is driven frame by frame through ElementZoneSystem's own loop, with
// R3F's clock running on wall time beside the world clock, as it does in the game.
describe.each([
  { name: 'a pause', begin: () => setActive(false), end: play },
  { name: 'a hitstop', begin: (from, to) => useGameStore.setState({ hitstopStart: from, hitstopUntil: to }), end: () => {} },
])('an element zone, held by $name', ({ begin, end }) => {
  beforeEach(() => {
    frameLoops.length = 0;
    useGameStore.setState({ isDay: true });
  });

  it('outlives a hold longer than its life, and then expires on world time', async () => {
    const { ElementZoneSystem, getLiveZones } = await import('../../src/world/ElementZoneSystem.jsx');
    const { requestZone } = await import('../../src/game/elemancerChannel.js');
    const { ZONE_DEFS } = await import('../../src/game/elementZones.js');
    const life = ZONE_DEFS.burning.ttl;
    render(<ElementZoneSystem />);
    const loop = frameLoops[frameLoops.length - 1];
    const zones = () => getLiveZones().zones.filter((z) => z.kind === 'burning').length;
    let wall = 1e6; // ms
    const frames = (ms) => {
      for (const until = wall + ms; wall < until;) {
        wall += 100;
        tickWorldClock(wall);
        loop({ clock: { getElapsedTime: () => wall / 1000 } }, 0.1);
      }
    };
    requestZone({ kind: 'burning', pos: { x: 0, y: 64, z: 0 } });
    frames(1000);
    expect(zones(), 'the zone was never spawned — nothing below is meaningful').toBe(1);
    const heldMs = (life + 5) * 1000;
    begin(wall, wall + heldMs);
    frames(heldMs);
    end();
    frames(500);
    expect(zones(), `a ${life} s zone expired across a ${heldMs / 1000} s hold`).toBe(1);
    frames(life * 1000);
    expect(zones(), 'the zone never expired on world time after the hold').toBe(0);
  });
});

const mountStatsProvider = async () => {
  const { GameSystemsProvider } = await import('../../src/GameSystems.jsx');
  render(<GameSystemsProvider><div /></GameSystemsProvider>);
};

describe.each(HOLDS)('the player stats provider, held by $name', ({ hold, release }) => {
  it('mana regenerates in play, holds while the world is held, and regenerates again on release', async () => {
    useGameStore.setState({ mana: 0, maxMana: 100 });
    await mountStatsProvider();
    advance(1000);
    expect(useGameStore.getState().mana, 'mana never regenerated in play').toBe(10);
    hold();
    advance(5000);
    expect(useGameStore.getState().mana, 'mana regenerated while the world was held').toBe(10);
    release();
    advance(1000);
    expect(useGameStore.getState().mana, 'mana did not regenerate after the release').toBe(20);
  });
});

// Health is credited by the WORLD time each tick covers (game/vitality.js), so these drive the world clock with the
// timers, a frame every 100 ms, as the game's frame loop does. A tick's first reading after a hold credits nothing.
const live = (ms) => { for (let t = 0; t < ms; t += 100) { advance(100); tickWorldClock(); } };

describe.each(HOLDS)('health on calm (W3-A V2), held by $name', ({ hold, release }) => {
  it('health comes back on calm in play, holds while the world is held, and comes back again on release', async () => {
    tickWorldClock();
    useGameStore.setState({ playerHealth: 40, maxHealth: 100, isAlive: true, lastHurtAt: null });
    await mountStatsProvider();
    live(1500);
    expect(useGameStore.getState().playerHealth, 'health never came back in a calm play (6 HP a second)').toBe(46);
    hold();
    live(5000);
    expect(useGameStore.getState().playerHealth, 'health came back while the world was held').toBe(46);
    release();
    live(1500);
    expect(useGameStore.getState().playerHealth, 'health did not come back after the release, or the hold was paid').toBe(52);
  });
});

describe('health on calm (W3-A V2): the 4 s after a hit', () => {
  it('flat for 4 s of world time after a hit, then back; a hit at 3 s restarts the clock; the dead gain nothing', async () => {
    const { worldNow } = await import('../../src/game/worldClock.js');
    tickWorldClock();
    useGameStore.setState({ playerHealth: 50, maxHealth: 100, isAlive: true, lastHurtAt: worldNow() });
    await mountStatsProvider();
    live(3500);
    expect(useGameStore.getState().playerHealth, 'health came back inside 4 s of a hit').toBe(50);
    useGameStore.setState({ lastHurtAt: worldNow() }); // a second hit, 3.5 s after the first
    live(3500);
    expect(useGameStore.getState().playerHealth, 'the second hit did not restart the clock').toBe(50);
    live(1000);
    expect(useGameStore.getState().playerHealth, 'health never came back after 4 s of calm').toBeGreaterThan(50);
    useGameStore.setState({ isAlive: false, playerHealth: 20 });
    live(5000);
    expect(useGameStore.getState().playerHealth, 'a dead player regenerated').toBe(20);
  });
});

describe('the player stats provider', () => {
  // The store holds no hunger (tests/store/hungerCut.test.js), so this reads what a starvation timer would spend:
  // health. Mana starts empty, so the provider's own regen interval, which sat beside the hunger one, shows the
  // provider's timers ran for the whole span.
  it('84 minutes of play cost no health', async () => {
    useGameStore.setState({ playerHealth: 100, maxHealth: 100, mana: 0, maxMana: 100, damageLockouts: {} });
    await mountStatsProvider();
    advance(84 * 60 * 1000);
    const s = useGameStore.getState();
    expect(s.mana, 'SETUP: the provider\'s timers never ran, so the health below is no reading').toBe(100);
    expect(s.playerHealth, 'a timer cost health over a long session with nothing attacking').toBe(100);
  });
});
