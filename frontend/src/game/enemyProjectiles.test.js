import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { stepEnemyProjectiles, arrowLaunch, ARCHER_DRAW_HEIGHT, ARROW_SOURCE_BACK_M, ENEMY_PROJECTILE_SPEED_SCALE, ENEMY_PROJECTILE_HIT_RADIUS, ENEMY_PROJECTILE_TTL_SEC } from './enemyProjectiles.js';

const mk = (pos, vel, age = 0) => ({ id: 1, position: new THREE.Vector3(...pos), velocity: new THREE.Vector3(...vel), age });
const FAR_PLAYER = new THREE.Vector3(999, 999, 999);

describe('stepEnemyProjectiles (pure)', () => {
  it('advances position by velocity * dt * 60 (legacy per-frame-at-60fps units), mutating IN PLACE (zero alloc)', () => {
    const p = mk([0, 0, 0], [0.4, 0, 0]);
    const posRef = p.position;
    const { survivors } = stepEnemyProjectiles([p], 1 / 60, FAR_PLAYER);
    expect(survivors).toHaveLength(1);
    expect(p.position).toBe(posRef);                       // same object — no clone per step
    expect(p.position.x).toBeCloseTo(0.4, 5);              // 0.4 * (1/60) * 60
    expect(ENEMY_PROJECTILE_SPEED_SCALE).toBe(60);
  });

  it('expires at TTL: age >= 3s drops out, none lands', () => {
    const p = mk([0, 0, 0], [0, 0, 0], 2.99);
    const r1 = stepEnemyProjectiles([p], 0.005, FAR_PLAYER);
    expect(r1.survivors).toHaveLength(1);                  // 2.995 < 3
    const r2 = stepEnemyProjectiles(r1.survivors, 0.01, FAR_PLAYER);
    expect(r2.survivors).toHaveLength(0);                  // 3.005 >= 3
    expect(r2.landed.length).toBe(0);
    expect(ENEMY_PROJECTILE_TTL_SEC).toBe(3);
  });

  it('player hit inside 1.5u: removed + counted', () => {
    const player = new THREE.Vector3(1, 0, 0);
    const p = mk([0, 0, 0], [0, 0, 0]);                     // 1.0u away < 1.5
    const { survivors, landed } = stepEnemyProjectiles([p], 0.016, player);
    expect(landed.length).toBe(1);
    expect(survivors).toHaveLength(0);
    expect(ENEMY_PROJECTILE_HIT_RADIUS).toBe(1.5);
  });

  it('no membership change => survivors are the SAME refs in the same order (caller can detect transitions by length)', () => {
    const a = mk([0, 0, 0], [0.1, 0, 0]); const b = mk([5, 0, 0], [0, 0.1, 0], 1);
    const { survivors, landed } = stepEnemyProjectiles([a, b], 0.016, FAR_PLAYER);
    expect(landed.length).toBe(0);
    expect(survivors[0]).toBe(a);
    expect(survivors[1]).toBe(b);
  });
});

// AN ARROW THAT PASSED STRAIGHT THROUGH THE PLAYER.
//
// This is hurl.js's twin, and it had the exact defect hurl.js was rewritten to fix: the whole frame delta
// integrated in ONE jump, with a single post-advance point sample against a 1.5 u hit radius. At 24 u/s a
// dead-centre pass is missed once dt exceeds ~0.125 s, and a 1.4 u grazing pass needs only ~0.045 s.
// Nothing clamps dt: @react-three/fiber 9.5.0 passes clock.getDelta() straight through, the system
// forwards it raw, and there is no project-level cap -- while hurl.js's own header records dt = 0.50 s
// OBSERVED in this repo at nearly identical geometry.
describe('stepEnemyProjectiles — a frame spike cannot tunnel an arrow through you', () => {
  const V = (x, y, z) => ({
    x, y, z,
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; },
    distanceTo(o) { return Math.hypot(this.x - o.x, this.y - o.y, this.z - o.z); },
  });
  const arrow = (fromZ, dirZ = 1) => ({ position: V(0, 0, fromZ), velocity: V(0, 0, dirZ * 0.4), age: 0 });
  const PLAYER = V(0, 0, 0);

  it('registers a DEAD-CENTRE pass on a long frame', () => {
    // 0.5s at 24 u/s is 12 units -- from -6 straight through the player to +6, entirely past the radius.
    const { landed, survivors } = stepEnemyProjectiles([arrow(-6)], 0.5, PLAYER);
    expect(landed.length, 'the arrow passed through the player and was never counted').toBe(1);
    expect(survivors).toHaveLength(0);
  });

  it('registers a GRAZING pass, which needs only a ~45ms frame to be missed', () => {
    const grazing = { position: V(1.4, 0, -3), velocity: V(0, 0, 0.4), age: 0 };
    const { landed } = stepEnemyProjectiles([grazing], 0.3, PLAYER);
    expect(landed.length, 'the grazing pass was missed').toBe(1);
  });

  it('counts a passing arrow ONCE, not once per substep', () => {
    // The opposite error, and just as invisible: a substepped loop that kept going after a hit would turn
    // one arrow into a dozen 15-damage hits on a long frame.
    const { landed } = stepEnemyProjectiles([arrow(-6)], 1.0, PLAYER);
    expect(landed.length).toBe(1);
  });

  it('still misses an arrow that genuinely goes past — the control', () => {
    const wide = { position: V(8, 0, -6), velocity: V(0, 0, 0.4), age: 0 };
    const { landed, survivors } = stepEnemyProjectiles([wide], 0.3, PLAYER);
    expect(landed.length, 'an arrow eight units off-axis "hit" the player').toBe(0);
    expect(survivors).toHaveLength(1);
  });

  it('advances the same TOTAL distance as the unsubstepped version, within the frame cap', () => {
    const a = arrow(-100);
    stepEnemyProjectiles([a], 0.1, V(0, 0, 500));
    expect(a.position.z).toBeCloseTo(-100 + 0.1 * 0.4 * 60, 6);
    expect(a.age).toBeCloseTo(0.1, 6);
  });

  it('caps a pathological frame instead of running hundreds of substeps', () => {
    const a = arrow(-1000);
    stepEnemyProjectiles([a], 30, V(0, 0, 5000));
    expect(a.age, 'a 30-second frame advanced the arrow 30 seconds').toBeLessThanOrEqual(0.25 + 1e-9);
  });

  it('survives a garbage delta rather than emitting NaN positions', () => {
    const a = arrow(-5);
    stepEnemyProjectiles([a], NaN, PLAYER);
    expect(Number.isFinite(a.position.z)).toBe(true);
  });
});

describe('stepEnemyProjectiles — a wall stops an arrow', () => {
  // A wall face across the arrow's path at x = WALL: blocked(a, b) when the segment from a to b crosses it.
  const WALL = -2;
  const crosses = (a, b) => (a.x - WALL) * (b.x - WALL) <= 0 && a.x !== b.x;
  const PLAYER = new THREE.Vector3(0, 0, 0);
  const arrow = (x) => mk([x, 0, 0], [0.4, 0, 0]);

  it('an arrow that meets the wall is spent: no hit, and gone', () => {
    const { landed, survivors } = stepEnemyProjectiles([arrow(-6)], 0.5, PLAYER, crosses);
    expect(landed.length).toBe(0);
    expect(survivors).toHaveLength(0);
  });

  it('an arrow within the hit radius but with a wall between it and the player does not hit through the wall', () => {
    // The arrow sits 1.4 m from the player, inside the hit radius, with a wall at x = -0.6 between them.
    const between = (a, b) => (a.x + 0.6) * (b.x + 0.6) <= 0 && a.x !== b.x;
    const { landed } = stepEnemyProjectiles([mk([-1.4, 0, 0], [0, 0, 0])], 0.02, PLAYER, between);
    expect(landed.length).toBe(0);
  });

  it('with no wall on its way the same arrow still lands', () => {
    const { landed } = stepEnemyProjectiles([arrow(-6)], 0.5, PLAYER, () => false);
    expect(landed.length).toBe(1);
  });
});

describe('arrowLaunch — an archer holds its arrow at a player behind a wall', () => {
  const wallAt = (W) => (a, b) => (a.x - W) * (b.x - W) <= 0 && a.x !== b.x;

  it('with a wall between its chest and the player it does not loose', () => {
    expect(arrowLaunch([-8, 0, 0], [0, 1.6, 0], wallAt(-3))).toBeNull();
  });

  it('in the open it looses a metre out from its chest, toward the player', () => {
    const shot = arrowLaunch([-8, 0, 0], [0, ARCHER_DRAW_HEIGHT, 0], wallAt(5));
    expect(shot.dir).toEqual({ x: 1, y: 0, z: 0 });
    expect(shot.origin).toEqual({ x: -7, y: ARCHER_DRAW_HEIGHT, z: 0 });
  });
});

describe('a landed arrow says where it came from', () => {
  it('gives a point back along its flight, so the hit is shown from the arrow\'s side', () => {
    const p = { position: new THREE.Vector3(-0.2, 0, 0), velocity: new THREE.Vector3(0.4, 0, 0), age: 0 };
    const { landed } = stepEnemyProjectiles([p], 1 / 60, new THREE.Vector3(0, 0, 0));
    expect(landed).toHaveLength(1);
    expect(landed[0].arrow, 'the arrow that landed carries its archer\'s blow').toBe(p);
    expect(landed[0].from[0]).toBeCloseTo(p.position.x - ARROW_SOURCE_BACK_M, 6);
    expect(landed[0].from[1]).toBeCloseTo(0, 6);
    expect(landed[0].from[2]).toBeCloseTo(0, 6);
  });
});
