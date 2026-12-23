import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { stepEnemyProjectiles, arrowLaunch, makeArrow, ARCHER_DRAW_HEIGHT, ARROW_SOURCE_BACK_M, ARROW_SPEED, ARROW_HIT_RADIUS, ARROW_STUCK_SEC, ENEMY_PROJECTILE_TTL_SEC } from './enemyProjectiles.js';
import { BASE_MOVE_SPEED } from './locomotion.js';

/** An arrow at `pos` flying along the unit `dir`, as an archer's shot leaves the bow. */
const loose = (pos, dir = [1, 0, 0], opts = {}) => makeArrow(1, { origin: { x: pos[0], y: pos[1], z: pos[2] }, dir: { x: dir[0], y: dir[1], z: dir[2] } }, THREE.Vector3, opts);
const FAR = { x: 999, y: 999, z: 999 };
const EYE = { x: 0, y: 0, z: 0 };
/** Fly `list` for `sec` in frames of `dt`; everything that landed. */
const fly = (list, sec, eye = EYE, blocked = null, dt = 1 / 60, heard = null) => {
  const all = [];
  for (let t = 0; t < sec - 1e-9; t += dt) all.push(...stepEnemyProjectiles(list, dt, eye, blocked, heard));
  return all;
};

describe('an arrow in the air', () => {
  it('flies at its own speed, moved in place, and is gone after its time', () => {
    const p = loose([0, 0, 0]);
    const at = p.position;
    const list = [p];
    stepEnemyProjectiles(list, 0.1, FAR);
    expect(p.position).toBe(at);
    expect(p.position.x).toBeCloseTo(ARROW_SPEED * 0.1, 5);
    fly(list, ENEMY_PROJECTILE_TTL_SEC, FAR);
    expect(list).toHaveLength(0);
  });

  it('can be sidestepped from twelve metres: a player who walks off as it is loosed is missed, one who stands is hit', () => {
    const shot = () => [loose([-11, 0, 0])];
    expect(fly(shot(), 2)).toHaveLength(1);
    const eye = { x: 0, y: 0, z: 0 };
    const list = shot();
    let hit = 0;
    for (let t = 0; t < 2; t += 1 / 60) {
      if (t > 0.35) eye.z += BASE_MOVE_SPEED / 60; // a third of a second to see it
      hit += stepEnemyProjectiles(list, 1 / 60, eye).length;
    }
    expect(hit).toBe(0);
  });

  it('meets the body from the shins to the crown, and passes a hand\'s breadth beside it', () => {
    const at = (y, z) => fly([loose([-4, y, z])], 1).length;
    expect(at(-1.4, 0), 'the shins').toBe(1);
    expect(at(0.1, ARROW_HIT_RADIUS - 0.1)).toBe(1);
    expect(at(0, ARROW_HIT_RADIUS + 0.15), 'beside').toBe(0);
    expect(at(1.2, 0), 'over the head').toBe(0);
  });

  it('whistles once as it comes near', () => {
    const heard = [];
    fly([loose([-12, 0, 2])], 2, EYE, null, 1 / 60, (_, what) => heard.push(what));
    expect(heard).toEqual(['whistle']);
  });
});

describe('a long frame', () => {
  it('cannot carry an arrow through the player, dead centre or grazing, and counts it once', () => {
    for (const z of [0, ARROW_HIT_RADIUS - 0.1]) for (const dt of [0.045, 0.125, 0.25, 1]) expect(fly([loose([-3, 0, z])], 1, EYE, null, dt), `z ${z}, frames of ${dt}`).toHaveLength(1);
  });

  it('is capped, and a garbage one moves nothing', () => {
    const p = loose([-100, 0, 0]);
    stepEnemyProjectiles([p], 30, FAR);
    expect(p.age).toBeLessThanOrEqual(0.25 + 1e-9);
    const x = p.position.x;
    stepEnemyProjectiles([p], NaN, FAR);
    expect(p.position.x).toBe(x);
  });
});

describe('a wall', () => {
  const wallAt = (W) => (a, b) => (a.x - W) * (b.x - W) <= 0 && a.x !== b.x;

  it('holds the arrow that meets it for a while with its point in the face, and it hurts nobody', () => {
    const p = loose([-6, 0, 0]);
    const list = [p];
    const heard = [];
    expect(fly(list, 0.5, EYE, wallAt(-1), 1 / 60, (_, what) => heard.push(what))).toHaveLength(0);
    expect(p.position.x).toBeCloseTo(-1, 1);
    expect(heard).toContain('stuck');
    expect(list).toHaveLength(1);
    fly(list, ARROW_STUCK_SEC, { x: -1, y: 0, z: 0 }, wallAt(-1));
    expect(list).toHaveLength(0);
  });

  it('shelters a player the arrow is within reach of', () => {
    const p = loose([-0.65, 0, 0], [0, 0, 1]);
    expect(stepEnemyProjectiles([p], 0.01, EYE, wallAt(-0.3))).toHaveLength(0);
    expect(stepEnemyProjectiles([loose([-0.65, 0, 0], [0, 0, 1])], 0.01, EYE, () => false)).toHaveLength(1);
  });

  it('keeps an archer from loosing at a player behind it; in the open it looses a metre out from its chest', () => {
    expect(arrowLaunch([-8, 0, 0], [0, 1.6, 0], wallAt(-3))).toBeNull();
    const shot = arrowLaunch([-8, 0, 0], [0, ARCHER_DRAW_HEIGHT, 0], wallAt(5));
    expect(shot.dir).toEqual({ x: 1, y: 0, z: 0 });
    expect(shot.origin).toEqual({ x: -7, y: ARCHER_DRAW_HEIGHT, z: 0 });
  });
});

describe('a landed arrow', () => {
  it('says where it came from, back along its flight', () => {
    const [{ arrow, from }] = fly([loose([-3, 0, 0])], 1);
    expect(from[0]).toBeCloseTo(arrow.position.x - ARROW_SOURCE_BACK_M, 6);
    expect(from[1]).toBeCloseTo(0, 6);
  });

  it('carries its own damage, and its archer\'s own lockout key', () => {
    const [a, b] = fly([loose([-3, 0, 0], [1, 0, 0], { damage: 7, owner: 4 }), loose([-3, 0, 0], [1, 0, 0], { damage: 22, owner: 5 })], 1).map((l) => l.arrow);
    expect([a.damage, b.damage]).toEqual([7, 22]);
    expect(a.key).not.toBe(b.key);
  });
});
