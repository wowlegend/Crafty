import { describe, expect, it } from 'vitest';
import { slams, slideMob, stepSlides, tossHeight, heft } from './mobSlide.js';
import { GameMethods } from '../GameMethods.ts';
import { freezeMob, isFrozen, shatter } from './frost.js';

const mob = (type, extra) => ({ id: 1, type, health: 100, maxHealth: 100, position: { x: 0, y: 1, z: 0 }, ...extra });
const run = (e, dt, floor) => { for (let t = 0; t < 1.2; t += dt) stepSlides([e], dt, floor); return e; };

describe('a blow throws a monster', () => {
  it('as far at 20 frames a second as at 120, over several frames and not in one', () => {
    const a = mob('zombie'), b = mob('zombie');
    slideMob(a, 0, -1, 2, 0);
    slideMob(b, 0, -1, 2, 0);
    stepSlides([a], 1 / 60);
    expect(a.position.z).toBeGreaterThan(-0.6);
    run(a, 1 / 120);
    run(b, 1 / 20);
    expect(a.position.z).toBeCloseTo(b.position.z, 1);
    expect(a.position.z).toBeCloseTo(-2 * heft(a), 1);
    expect(a.slide).toBeNull();
  });

  it('a small one farther than a brute, and a captain least of its kind', () => {
    expect(heft(mob('skitterling'))).toBeGreaterThan(heft(mob('zombie')));
    expect(heft(mob('moss_brute'))).toBeLessThan(heft(mob('zombie')) * 0.75);
    expect(heft(mob('zombie', { elite: 'captain' }))).toBeLessThan(heft(mob('zombie')) * 0.5);
  });

  it('never through a wall, not even one that climbs', () => {
    for (const type of ['zombie', 'spider']) {
      const e = mob(type);
      slideMob(e, 0, -1, 3, 0);
      run(e, 1 / 60, (_x, z) => (z < -1 ? 6 : 0.5));
      expect([type, e.position.z > -1.2]).toEqual([type, true]);
    }
  });

  it('to the face of an old arch, which is no ground, and not through it', () => {
    GameMethods.wallBetween = (a, b) => (a.z > -1 && b.z <= -1 ? ((a.z + 1) / (a.z - b.z)) * Math.hypot(b.x - a.x, b.z - a.z) : null);
    try {
      const ends = [1 / 20, 1 / 60, 1 / 120].map((dt) => { const e = mob('zombie'); slideMob(e, 0, -1, 5, 0, 1); return run(e, dt, () => 0.5).position.z; });
      for (const z of ends) expect(z).toBeCloseTo(-0.6, 2); // half its body before it
      const off = mob('zombie', { position: { x: 0, y: 1, z: -0.6 } });
      slideMob(off, 0, 1, 2, 0);
      expect(run(off, 1 / 60, () => 0.5).position.z).toBeGreaterThan(0.5);
      GameMethods.wallBetween = (a) => (a.y - 0.5 < 1.2 ? 0 : null); // it stands in a shrine's steps, 1.2 m high
      const within = mob('zombie');
      slideMob(within, 0, -1, 2, 0, 1);
      expect(run(within, 1 / 60, () => 0.5).position.z).toBeLessThan(-1.5);
    } finally { delete GameMethods.wallBetween; }
  });

  it('against a wall once, with what it had left to go, and never for a nudge', () => {
    const heard = [], floor = (_x, z) => (z < -1 ? 6 : 0.5);
    slams.hear = (e, left, way) => { heard.push([e.id, left > 0.55, Math.round(way.z)]); };
    const e = mob('zombie');
    slideMob(e, 0, -1, 3, 0, 1); run(e, 1 / 60, floor);
    expect(heard).toEqual([[1, true, -1]]);
    slideMob(e, 0, -1, 0.3, 0, 1); run(e, 1 / 60, floor);
    slideMob(mob('zombie'), 0, 1, 3, 0, 1);
    // A hole behind the wall draws it along every frame: that is no throw.
    for (let i = 0; i < 60; i++) { slideMob(e, 0, -1, 1.4, 0); stepSlides([e], 1 / 60, floor); }
    expect(heard).toHaveLength(1);
    slams.hear = null;
  });

  it('into the air and down again when the blow lifts', () => {
    const e = mob('zombie');
    slideMob(e, 1, 0, 1, 1000, 2);
    expect(tossHeight(e, 1000)).toBe(0);
    expect(tossHeight(e, 1000 + e.toss.ms / 2)).toBeCloseTo(e.toss.h);
    expect(tossHeight(e, 1000 + e.toss.ms + 1)).toBe(0);
  });
});

describe('frozen', () => {
  it('a monster neither moves nor strikes, and is not thrown', () => {
    const e = mob('zombie', { windupUntil: 900 });
    expect(freezeMob(e, 500, 4000)).toBe(true);
    expect(isFrozen(e, 4400)).toBe(true);
    expect(isFrozen(e, 4600)).toBe(false);
    expect(e.staggerUntil).toBe(4500);
    expect(e.windupUntil).toBe(0);
    slideMob(e, 1, 0, 3, 600);
    expect(e.slide).toBeUndefined();
  });

  it('neither a neighbour nor an animal, but a hunted one', () => {
    expect(freezeMob(mob('villager', { isNPC: true }), 0, 1000)).toBe(false);
    expect(freezeMob(mob('pig', { passive: true }), 0, 1000)).toBe(false);
  });

  it('one more hit ends a common monster and only wounds a captain', () => {
    const common = mob('zombie', { health: 100, frozenUntil: 9999 });
    expect(shatter(common, 12)).toBeGreaterThanOrEqual(common.health);
    expect(isFrozen(common, 0)).toBe(false);
    const captain = mob('zombie', { health: 1000, maxHealth: 1000, elite: 'captain', frozenUntil: 9999 });
    const hurt = shatter(captain, 50);
    expect(hurt).toBeGreaterThan(200);
    expect(hurt).toBeLessThan(500);
  });

  it('in a mission a common monster breaks as it does outside, and only its guardian is wounded', () => {
    const ice = { health: 100, maxHealth: 100, frozenUntil: 9999, mission: 'rift' };
    expect(shatter(mob('zombie', { ...ice }), 12)).toBe(100);
    for (const guardian of [{ missionBoss: true }, { keeper: true }, { warden: true }]) expect(shatter(mob('zombie', { ...ice, ...guardian }), 12)).toBeLessThan(40);
  });
});
