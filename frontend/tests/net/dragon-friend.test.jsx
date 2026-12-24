// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { mountBoss } from '../_support/mountBoss.jsx';
import { setNetRole, net } from '../../src/net/role.js';
import { setAway, setFriends } from '../../src/net/players.js';
import { dragonFeed } from '../../src/net/dragonFeed.js';
import { strainNow } from '../../src/game/bossCombat.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { worldNow } from '../../src/game/worldClock.js';
import '../../src/dragon/Dragon.tsx'; // read here and not in the hook below, which has ten seconds on however busy a machine

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/render/Outlines.jsx', () => ({ Outlines: () => null }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// One dragon, two browsers, through the real frame loop: the leader's hunts whoever is nearest and says what it winds
// up; a friend's flies where the leader has it and lands those blows on its own player alone.
const GROUND = 20, EYE = 1.62;
let boss;
const hits = [];
const asked = [];
const run = async (frames) => { for (let i = 0; i < frames; i++) await boss.frame(); };

beforeAll(async () => {
  boss = await mountBoss({ bossPhase: 1, bossTier: 0, ground: GROUND, eye: EYE, storeState: { damagePlayer: (n, source) => { hits.push(source); } } });
});
afterAll(() => boss.unmount());
beforeEach(() => {
  hits.length = 0;
  asked.length = 0;
  dragonFeed.reset();
  boss.resetBossCombat(boss.bossCombat);
  boss.posRef.current = [0, GROUND + 0.8, 10];
  boss.camera.position.set(0, GROUND + EYE, 0);
  setNetRole('solo');
  setFriends([], 0);
  net.dragonMove = null;
});

describe('the dragon on a friend\'s screen', () => {
  const guest = () => setNetRole('guest', (name, args) => { asked.push([name, args]); return true; });
  const says = (over = {}) => { dragonFeed.pose = { x: 3, y: GROUND + 0.8, z: 0, yaw: -Math.PI / 2, stagger: 0, down: 0, heardAt: worldNow(), ...over }; };

  it('goes where the leader has it and starts nothing itself', async () => {
    guest();
    says();
    await run(90);
    expect(boss.posRef.current[0]).toBeCloseTo(3, 1);
    expect(boss.posRef.current[2]).toBeCloseTo(0, 1);
    expect(hits).toEqual([]); // in reach of its bite for a second, and the leader has said nothing
    expect(boss.bossCombat.move).toBe(null);
  });

  it('lands the bite it is told of on the player who stays, and not on one who left', async () => {
    guest();
    says();
    await run(60);
    dragonFeed.moves.push({ m: 'bite', a: [0, GROUND, 0], w: 400, at: performance.now() });
    await run(12);
    expect(boss.bossCombat.move).toBe('bite');
    await run(20);
    expect(hits).toEqual(['Shadow Dragon Bite']);
    dragonFeed.moves.push({ m: 'bite', a: [0, GROUND, 0], w: 400, at: performance.now() });
    await run(4);
    boss.camera.position.x = -20;
    await run(30);
    expect(hits).toHaveLength(1);
  });

  it('a move told of before the last one landed here takes nothing from it, and an old one is not begun', async () => {
    guest();
    says();
    await run(60);
    dragonFeed.moves.push({ m: 'bite', a: [0, GROUND, 0], w: 400, at: performance.now() });
    await run(5);
    dragonFeed.moves.push({ m: 'roar', a: [0, GROUND, 0], w: 900, at: performance.now() }, { m: 'bite', a: [0, GROUND, 0], w: 400, at: performance.now() - 5000 });
    await run(3);
    expect(hits).toEqual(['Shadow Dragon Bite']);
    expect(boss.bossCombat.move).toBe('roar');
  });

  it('a dodge that staggers it here is asked of the leader, once', async () => {
    guest();
    says();
    await run(60);
    boss.bossCombat.staggerUntil = worldNow() + 1400;
    await run(20);
    expect(asked).toEqual([['dragon.stagger', { ms: expect.any(Number), down: false }]]);
  });

  it('gets up at once when its phase breaks while it lies there, whatever a late word still says, and bites after', async () => {
    guest();
    says({ stagger: 4080 });
    await run(20);
    expect(boss.bossCombat.staggerUntil).toBeGreaterThan(worldNow() + 3000);
    dragonFeed.moves.push({ m: 'rage', a: [0, GROUND, 0], w: 1300, at: performance.now() });
    await run(1);
    says({ stagger: 3700 }); // sent before the blow that broke it, and here after
    await run(3);
    expect(boss.bossCombat.move).toBe('rage');
    says();
    await run(100);
    dragonFeed.moves.push({ m: 'bite', a: [0, GROUND, 0], w: 400, at: performance.now() });
    await run(30);
    expect(hits).toContain('Shadow Dragon Bite');
  });

  it('cries out as it falls from the sky and shakes the ground it meets, and what it charges into, once each', async () => {
    guest();
    const heard = [], voices = async (frames) => { heard.length = 0; await run(frames); return [...heard]; };
    useGameStore.setState({ playSpatialSound: (name) => heard.push(name) });
    says({ x: 0, y: GROUND + 12, z: 9 });
    await run(60);
    says({ x: 0, y: GROUND + 12, z: 9, stagger: 3600 });
    expect(await voices(2)).toEqual(['death:dragon']);
    says({ x: 0, y: GROUND + 0.8, z: 9, stagger: 3500 });
    expect(await voices(60)).toEqual(['slam']);
    says({ x: 0, z: 9 });
    await run(200); // it is up again
    dragonFeed.moves.push({ m: 'charge', a: [0, GROUND, 0], w: 700, at: performance.now() });
    await run(50);
    says({ x: 0, z: 5, stagger: 3184 });
    expect(await voices(20)).toEqual(['slam']);
    useGameStore.setState({ playSpatialSound: null });
  });

  it('fills the bar under its life as it fills for the leader', async () => {
    guest();
    says({ strain: 0.4 });
    await run(3);
    expect(strainNow(boss.bossCombat, worldNow())).toBeCloseTo(0.4);
    says();
    await run(3);
    expect(strainNow(boss.bossCombat, worldNow())).toBe(0);
  });

  it('takes up no move it does not know', async () => {
    guest();
    says();
    dragonFeed.moves.push({ m: 'constructor', a: [0, GROUND, 0], w: 100, at: performance.now() });
    await run(20);
    expect(boss.bossCombat.move).toBe(null);
  });
});

describe('the dragon on the leader\'s screen', () => {
  it('hunts the friend beside it, tells what it winds up, and hurts nobody far away', async () => {
    setNetRole('host');
    boss.camera.position.set(60, GROUND + EYE, 60);
    setFriends([{ id: 1, self: false, alive: true, x: 0, y: GROUND + EYE, z: 7 }], 0);
    const told = [];
    net.dragonMove = (m, aim) => told.push([m, aim]);
    await run(120);
    expect(told[0]).toEqual(['fireball', [0, GROUND, 7]]);
    expect(Math.hypot(boss.posRef.current[0], boss.posRef.current[2] - 7), 'it circles the friend').toBeLessThan(24);
    expect(hits).toEqual([]);
  });

  it('flies on while the leader looks at another tab: at the friend, never at the leader, with its moves told in time', async () => {
    setNetRole('host');
    // The leader stands under it, looking elsewhere (their page is away), and the friend further off.
    setFriends([{ id: 1, self: false, alive: true, x: 0, y: GROUND + EYE, z: -9 }], 0);
    setAway(true);
    const told = [];
    net.dragonMove = (m, aim, ms) => told.push([m, aim, ms]);
    await run(2);
    let flown = 0, was = [...boss.posRef.current];
    for (let i = 0; i < 400; i++) {
      await boss.beat();
      const at = boss.posRef.current;
      flown += Math.hypot(at[0] - was[0], at[2] - was[2]);
      was = [...at];
    }
    setAway(false);
    expect(flown, 'it hung in the air').toBeGreaterThan(20);
    expect(told.length).toBeGreaterThan(3);
    for (const [, aim, ms] of told) { expect(aim).toEqual([0, GROUND, -9]); expect(ms).toBeGreaterThan(300); }
    expect(hits).toEqual([]);
  });
});
