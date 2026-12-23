// @vitest-environment jsdom
//
// THE DEV HOOK ambientAttempts MAKES THE REFILL'S OWN PICK AND ASKS THE DOOR (W3-A N2; systems/SpawnerSystem.jsx,
// systems/spawnMob.js hostileAt). tests/e2e/first-night.spec.js beat (g) stands 40 m west of a lantern and reads 200
// attempts: none within the 16 m ward while the lantern stands, some once it is mined. This mounts the real
// SpawnerSystem with the real store and calls the hook as the beat does, on a flat night world, so the beat reads the
// ward the door applies and not one the hook makes up.
//
// NOT CHECKED HERE: the chunk streamer (a fixed set of loaded chunks stands in) and the creature roster's own pick (its
// chunk is not loaded); the beat in the game reads both.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { callTestHook, _resetBridge } from '../../src/devtest/testBridge.js';
import { WARD_RADIUS_M } from '../../src/game/lights.js';
import { ecs } from '../../src/ecs/world.js';

const PLAYER = vi.hoisted(() => ({ x: 20, y: 12, z: 0 }));
const FRAME = vi.hoisted(() => ({ run: null }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (fn) => { FRAME.run = fn; },
  useThree: () => ({ camera: { position: PLAYER } }),
}));

// 60 m from the Hearth's brazier, so the lit Hearth's own ward does not cover the lantern's place.
const LANTERN = Object.freeze({ x: 60, y: 10, z: 0 });
const CENTRE = [LANTERN.x + 0.5, LANTERN.z + 0.5];
const CHUNKS = [];
for (let cx = -4; cx <= 8; cx++) for (let cz = -6; cz <= 5; cz++) CHUNKS.push(`${cx}_${cz}`);
const flat = (p) => Math.hypot(p[0] - CENTRE[0], p[1] - CENTRE[1]);

beforeEach(() => {
  _resetBridge();
  ecs.clear?.();
  useGameStore.setState({
    isDay: false, nightCount: 1, hearthLit: true, hearthFlame: 1, lanterns: [LANTERN],
    getMobGroundLevel: () => 10, getMobFloor: null, getGeneratedChunks: () => new Set(CHUNKS), isSpawnChunkLoaded: false,
    creatureSpawn: null, addNotification: () => {},
  });
});
afterEach(() => { cleanup(); });

async function attempts(n) {
  const { SpawnerSystem } = await import('../../src/systems/SpawnerSystem.jsx');
  render(<SpawnerSystem />);
  return callTestHook('ambientAttempts', n);
}

describe('ambientAttempts', () => {
  it('answers one entry per attempt, each [x, z] in the refill\'s band or null, placing nothing', async () => {
    const out = await attempts(200);
    expect(Array.isArray(out) && out.length, 'the hook answered no list of 200').toBe(200);
    const placed = out.filter(Array.isArray);
    expect(placed.length, 'too few placements at night to read a ward by').toBeGreaterThanOrEqual(20);
    for (const p of placed) {
      const d = Math.hypot(p[0] - PLAYER.x, p[1] - PLAYER.z);
      expect(d, `a placement outside the refill's band: ${p}`).toBeGreaterThanOrEqual(28);
      expect(d).toBeLessThanOrEqual(85);
    }
    expect([...ecs.entities].length, 'the hook placed mobs').toBe(0);
  });
  it('puts none within the lantern\'s ward while it stands, and some once it is mined', async () => {
    const warded = await attempts(400);
    const inside = (list) => list.filter((p) => Array.isArray(p) && flat(p) < WARD_RADIUS_M).length;
    const edge = warded.filter((p) => Array.isArray(p) && flat(p) >= WARD_RADIUS_M && flat(p) < 30).length;
    expect(edge, 'SETUP: no attempt reached the ward\'s edge, so this stand cannot test the ward').toBeGreaterThan(0);
    expect(inside(warded), 'a hostile placement inside the lantern\'s ward').toBe(0);
    useGameStore.setState({ lanterns: [] });
    const open = callTestHook('ambientAttempts', 400);
    expect(inside(open), 'with the lantern mined, still none within 16 m of its place: the hook reads no ward at all').toBeGreaterThan(0);
  });
});

describe('the refill while the siege still has waves to stand', () => {
  /** The wild mobs standing after three of its seconds round a player at (x, 0). */
  const refilled = async (x) => {
    const { SpawnerSystem } = await import('../../src/systems/SpawnerSystem.jsx');
    PLAYER.x = x;
    render(<SpawnerSystem />);
    let t = performance.now();
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => t);
    for (let i = 0; i < 3; i++) { t += 1001; FRAME.run({}, 0.016); }
    clock.mockRestore();
    PLAYER.x = 20;
    return ecs.entities.length;
  };
  it('waits at home, and goes on round a player elsewhere, with a friend still holding the Hearth', async () => {
    useGameStore.setState({ siege: { night: 1, placing: true } });
    expect(await refilled(20)).toBe(0);
    expect(await refilled(100)).toBeGreaterThan(0);
    useGameStore.setState({ siege: null });
  });
});
