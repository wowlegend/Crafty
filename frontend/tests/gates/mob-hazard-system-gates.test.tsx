// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';

// The monsters' hazards and arrows as the game runs them: the real systems stepped through R3F, the real store's health,
// its per-attacker lockout and its hitstop. The rules alone are src/game/mobHazards.test.ts's and enemyProjectiles.test.js's.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { MobHazardSystem } = await import('../../src/systems/MobHazardSystem.tsx');
const { EnemyProjectileSystem } = await import('../../src/systems/EnemyProjectileSystem.tsx');
const { useGameStore } = await import('../../src/store/useGameStore');
const { castHazard, hazards } = await import('../../src/game/mobHazards.ts');
const { stanceFrame } = await import('../../src/game/combatStance.js');
const { stance } = await import('../../src/game/stanceState.js');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { ecs } = await import('../../src/ecs/world.ts');
const { MARK_SLOTS } = await import('../../src/render/hazardMarkMaterial.ts');

const BODY = { x: 0, y: 40.95, z: 0 }; // on ground at y 40
let r = null, mob = null, real;
const S = () => useGameStore.getState();
const lost = () => S().maxHealth - S().playerHealth;

beforeEach(async () => {
  real = useGameStore.getState();
  useGameStore.setState({ isAlive: true, sparring: false, playerHealth: S().maxHealth, damageLockouts: {}, _spawnTime: 0, hitstopUntil: 0, hitstopStart: 0,
    getMobFloor: () => 40, isPlayerInvincible: () => false, triggerHitstop: () => {}, playSpatialSound: null, playHitSound: null });
  stanceFrame([], BODY, 1 / 60);
  mob = ecs.add({ isMob: true, id: 71, type: 'moss_brute', health: 100, position: new THREE.Vector3(3, 40.5, 0) });
});
afterEach(async () => {
  if (r) await r.unmount();
  r = null;
  if (ecs.has(mob)) ecs.remove(mob);
  stance.bodySeen = false;
  useGameStore.setState(real, true);
  tickWorldClock(performance.now());
});

/** The marks' mesh, and how many of its slots are drawn. */
const marks = () => { let m = null; r.three().scene.traverse((o) => { if (o.material?.uniforms?.uMark) m = o; }); return m; };
const drawn = () => (marks().visible ? marks().material.uniforms.uMark.value.filter((v) => v.w > 0).length : 0);

describe('a slam in the running game', () => {
  it('shows its ring at once, fills it, costs the player its damage when it strikes, and leaves nothing drawn', async () => {
    r = await mountR3F(<MobHazardSystem />);
    castHazard({ kind: 'slam', x: 1, y: 40.5, z: 0, r: 3, warnMs: 500, damage: 20, owner: 71 });
    await r.step(2);
    expect(drawn()).toBe(1);
    const fill = () => marks().material.uniforms.uMark.value.find((v) => v.w > 0).z;
    const early = fill();
    await r.step(20);
    expect(fill()).toBeGreaterThan(early + 0.4);
    expect(lost()).toBe(0);
    await r.step(12);
    expect(lost()).toBeGreaterThan(0);
    await r.step(150);
    expect(drawn()).toBe(0);
    expect(marks().visible).toBe(false);
  });

  it('is held whole by a hitstop', async () => {
    r = await mountR3F(<MobHazardSystem />);
    castHazard({ kind: 'slam', x: 1, y: 40.5, z: 0, r: 3, warnMs: 300, damage: 20, owner: 71 });
    await r.step(6);
    const age = hazards[0].age;
    const now = performance.now();
    useGameStore.setState({ hitstopStart: now, hitstopUntil: now + 60000 });
    tickWorldClock(now + 10);
    await r.step(120);
    expect(hazards[0].age).toBe(age);
    expect(lost()).toBe(0);
  });

  it('fades with nobody hurt when its monster is staggered', async () => {
    r = await mountR3F(<MobHazardSystem />);
    castHazard({ kind: 'slam', x: 1, y: 40.5, z: 0, r: 3, warnMs: 400, damage: 20, owner: 71 });
    await r.step(5);
    mob.staggerUntil = Infinity;
    await r.step(60);
    expect(lost()).toBe(0);
    expect(drawn()).toBe(0);
  });

  it('every slot of the marks can be up at once, and all go when the world is cleared', async () => {
    r = await mountR3F(<MobHazardSystem />);
    for (let i = 0; i < 12; i++) castHazard({ kind: 'line', x: 20 + i, y: 40, z: 0, from: [20 + i, 40, 9], warnMs: 5000 });
    for (let i = 0; i < 8; i++) castHazard({ kind: 'fire', x: 20 + i * 4, y: 40, z: 20 });
    await r.step(3);
    expect(drawn()).toBe(MARK_SLOTS);
    hazards.length = 0;
    await r.step(30);
    expect(drawn()).toBe(0);
  });
});

describe('two archers', () => {
  it('whose arrows land together both hurt, each for its own damage', async () => {
    const hits = [];
    const damagePlayer = S().damagePlayer;
    useGameStore.setState({ damagePlayer: (...a) => { const before = S().playerHealth; damagePlayer(...a); hits.push(before - S().playerHealth); } });
    r = await mountR3F(<EnemyProjectileSystem />);
    const eye = [BODY.x, BODY.y + 0.67, BODY.z];
    S().spawnEnemyProjectile([6, 40.5, 0], eye, { damage: 9, owner: 1 });
    S().spawnEnemyProjectile([0, 40.5, 6], eye, { damage: 9, owner: 2 });
    await r.step(60);
    expect(hits).toHaveLength(2);
    for (const h of hits) expect(h).toBeGreaterThan(0);
  });
});

describe('an archer that looses', () => {
  it('is told whether the arrow flew: not at a player behind solid ground, nor at a point led into it', async () => {
    const wall = (a, b) => (a.x - 3) * (b.x - 3) < 0 && Math.min(a.z, b.z) < 2; // from z 2 up, x 3 is open
    r = await mountR3F(<EnemyProjectileSystem blocked={wall} />);
    const flying = () => { let n = 0; r.three().scene.traverse((o) => { if (o.isInstancedMesh && o.visible) n = Math.max(n, o.count); }); return n; };
    const shot = { damage: 9, owner: 1, speed: 15 };
    expect(S().spawnEnemyProjectile([12, 40.5, 0], [0, 41.6, 0], shot)).toBe(false);
    await r.step(1);
    expect(flying()).toBe(0);
    expect(S().spawnEnemyProjectile([12, 40.5, 6], [0, 41.6, 6], shot)).toBe(true);
    await r.step(1);
    expect(flying()).toBe(1);
  });
});
