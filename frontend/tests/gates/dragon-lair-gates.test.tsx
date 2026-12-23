// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountBoss } from '../_support/mountBoss.jsx';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/render/Outlines.jsx', () => ({ Outlines: () => null }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The dragon fights at its lair, in its own frame loop: whoever falls there or runs off is not followed.
const GROUND = 20, EYE = 1.62, S = 60;
let boss: Awaited<ReturnType<typeof mountBoss>>;
let store: typeof import('../../src/store/useGameStore.jsx').useGameStore;
let combat: typeof import('../../src/game/bossCombat.js');
let mobs: typeof import('../../src/ecs/world').ecs;
const spawned: string[] = [];

/** The player stands at (x, z): the camera, which the dragon reads for the player here, and the place the rest reads. */
const stand = (x: number, z: number) => {
  boss.camera.position.set(x, GROUND + EYE, z);
  store.setState({ gameCamera: boss.camera });
};
const fromDen = () => Math.hypot(boss.posRef.current[0]!, boss.posRef.current[2]!);

beforeAll(async () => {
  boss = await mountBoss({ bossPhase: 2, bossTier: 0, ground: GROUND, eye: EYE,
    storeState: { spawnMob: (_x: number, _z: number, type: string) => { spawned.push(type); return 1; } } });
  store = (await import('../../src/store/useGameStore.jsx')).useGameStore;
  combat = await import('../../src/game/bossCombat.js');
  mobs = (await import('../../src/ecs/world')).ecs;
});
afterAll(() => boss.unmount());
beforeEach(() => {
  combat.resetBossCombat(combat.bossCombat);
  Object.assign(combat.den, { x: 0, z: 0 });
  store.setState({ isAlive: true });
  spawned.length = 0;
});

describe('the dragon and a player who leaves its lair', () => {
  it('hunts a player inside it, turns for home behind one who has run, and starts nothing', async () => {
    boss.posRef.current = [60, GROUND + 12, 0];
    stand(90, 0);
    for (let f = 0; f < 2 * S; f++) await boss.frame();
    expect(boss.posRef.current[0], 'SETUP: it does not fly at a player in its lair').toBeGreaterThan(65);
    combat.bossCombat.move = null;
    stand(combat.FIGHT_M + 20, 0);
    const was = fromDen();
    const moves = new Set<string>();
    for (let f = 0; f < 6 * S; f++) { await boss.frame(); if (f > 3 * S && combat.bossCombat.move) moves.add(combat.bossCombat.move); }
    expect(fromDen(), 'it followed the player out').toBeLessThan(was - 20);
    expect([...moves]).toEqual([]);
  });

  it('leaves the fallen alone: no fire, no lava, no skeletons over YOU DIED', async () => {
    boss.posRef.current = [12, GROUND + 0.8, 0];
    Object.assign(combat.bossCombat, { stance: 'ground', stanceUntil: Infinity });
    stand(0, 0);
    store.setState({ isAlive: false });
    for (let f = 0; f < 12 * S; f++) { await boss.frame(); expect(combat.bossCombat.move).toBe(null); }
    expect(spawned).toEqual([]);
    store.setState({ isAlive: true });
    for (let f = 0; f < 4 * S && !combat.bossCombat.move; f++) await boss.frame();
    expect(combat.bossCombat.move, 'SETUP: it starts nothing on a living player either').not.toBe(null);
  });

  it('calls no more skeletons than its lair holds', async () => {
    const call = async () => {
      combat.resetBossCombat(combat.bossCombat);
      boss.posRef.current = [9, GROUND + 0.8, 0];
      Object.assign(combat.bossCombat, { stance: 'ground', stanceUntil: Infinity, cooldowns: { lava: Infinity, bite: Infinity, breath: Infinity, charge: Infinity, roar: Infinity, tailSweep: Infinity } });
      stand(0, 0);
      for (let f = 0; f < 3 * S; f++) await boss.frame();
    };
    await call();
    expect(spawned, 'SETUP: it called nobody').toEqual(['skeleton', 'skeleton']);
    const crowd = Array.from({ length: 6 }, (_, i) => mobs.add({ isMob: true, id: 900 + i, type: 'skeleton', health: 20, position: { x: i, y: GROUND, z: 5 } } as never));
    await call();
    for (const e of crowd) mobs.remove(e);
    expect(spawned).toHaveLength(2);
  });
});
