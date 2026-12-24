// @vitest-environment jsdom
import { describe, it, expect, vi, afterAll, beforeAll, beforeEach, afterEach } from 'vitest';
import { mountBoss } from '../_support/mountBoss.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { den } from '../../src/game/bossCombat.js';
import { setPlayerPoint, clearPlayerPoint } from '../../src/game/playerPoint.ts';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/render/Outlines.jsx', () => ({ Outlines: () => null }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('the dragon\'s fire, in its own frame loop, hurts who stands in it and says where it came from', () => {
  const GROUND = 20, EYE = 1.62, MOVES = ['fireball', 'lava', 'summon', 'bite', 'breath', 'charge', 'roar', 'tailSweep', 'dive', 'diveBomb', 'takeoff'];
  const initial = useGameStore.getState(), hits = [];
  let boss;
  beforeAll(async () => {
    boss = await mountBoss({ bossPhase: 2, bossTier: 0, ground: GROUND, eye: EYE, storeState: { damagePlayer: (amount, source, at) => { hits.push({ amount, source, at }); } } });
  });
  afterAll(async () => { await boss?.unmount(); useGameStore.setState(initial, true); });

  /** The first hit of `source` within ten seconds of a dragon 9 m to the east that has only `move` left. */
  const only = async (move, source) => {
    const { bossCombat, resetBossCombat, posRef, camera } = boss, sky = move === 'fireball';
    resetBossCombat(bossCombat);
    Object.assign(bossCombat, { stance: sky ? 'sky' : 'ground', stanceUntil: Infinity, pinned: false, cooldowns: Object.fromEntries(MOVES.filter((m) => m !== move).map((m) => [m, Infinity])) });
    posRef.current = [9, GROUND + (sky ? 12 : 0.8), 0];
    camera.position.set(0, GROUND + EYE, 0);
    useGameStore.setState({ gameCamera: camera });
    Object.assign(den, { x: 0, z: 0 });
    hits.length = 0;
    const hit = () => hits.find((h) => h.source === source);
    for (let f = 0; f < 600 && !hit(); f++) await boss.frame();
    return hit();
  };

  it('a fireball, from the mouth that let it go and not from the mark under the player', async () => {
    const hit = await only('fireball', 'Dragon Fireball impact');
    expect(hit?.amount, 'no fireball hurt anybody').toBeGreaterThan(5);
    expect(hit.at?.[0]).toBeGreaterThan(0.8);
  });

  it('its lava, from the middle of the pool', async () => {
    const hit = await only('lava', 'Burning Lava AOE');
    expect(hit?.amount, 'no lava hurt anybody').toBeGreaterThan(0);
    expect(Math.hypot(hit.at[0], hit.at[2])).toBeLessThan(4);
  });
});

describe('a blow at arm\'s length', () => {
  let initial;
  beforeEach(() => { initial = useGameStore.getState(); });
  afterEach(() => { clearPlayerPoint(); useGameStore.setState(initial, true); });

  it('points at the monster from where the player stands, not from the store\'s place of a moment ago', () => {
    // Running north past a monster: a fifth of a second ago the player was 2 m south of here, and it stands due east.
    useGameStore.setState({ isAlive: true, _spawnTime: 0, damageLockouts: {}, lastHitDir: null, playerPosition: { x: 0, y: 50, z: 2 }, gameCamera: { rotation: { y: 0 }, position: { x: 0.4, y: 50, z: 0 } } });
    setPlayerPoint({ x: 0.4, y: 49, z: 0 });
    useGameStore.getState().damagePlayer(10, 'zombie', [1.9, 49, 0]);
    expect(useGameStore.getState().lastHitDir?.angle).toBeCloseTo(Math.PI / 2, 5);
  });
});
