import { describe, it, expect } from 'vitest';
import { GLIDE, openGlide, stepGlide, glideVelocity, pathFor } from './glide.ts';

const v = { x: 0, y: 0, z: 0 };
/** Fly `g` for `seconds` under `ctl(t, g)`; the height won, the ground covered and the most height held at any time. */
function fly(g, seconds, ctl, hz = 60) {
  let y = 0, d = 0, top = 0;
  for (let t = 0; t < seconds; t += 1 / hz) {
    stepGlide(g, { yaw: 0, ...ctl(t, g) }, 1 / hz);
    glideVelocity(g, v);
    y += v.y / hz; d += Math.hypot(v.x, v.z) / hz; top = Math.max(top, y);
  }
  return { y, d, top };
}

describe('the kite', () => {
  it('sails: hands off, a metre of height buys at least eight of ground, faster than a run', () => {
    const g = openGlide(0, 0, -19, 0);
    const r = fly(g, 20, () => ({ pitch: 0 }));
    expect(r.d / -r.y).toBeGreaterThan(8);
    expect(g.speed).toBeGreaterThan(14);
  });
  it('a look round is not a dive', () => {
    expect(pathFor(-0.3, 1)).toBe(GLIDE.trim);
    expect(pathFor(0.1, 1)).toBe(GLIDE.trim);
  });
  it('dives fast, then spends the speed on height, and never ends higher than it began', () => {
    const g = openGlide(0, 0, -19, 0);
    const dive = fly(g, 2.5, () => ({ pitch: -1.2 }));
    expect(g.speed).toBeGreaterThan(30);
    const climb = fly(g, 3, () => ({ pitch: 0.7 }));
    expect(climb.top).toBeGreaterThan(8);
    expect(dive.y + climb.top).toBeLessThan(0);
  });
  it('no way of pumping the gaze or the brake climbs for free', () => {
    const ways = [
      (t) => ({ pitch: Math.sin(t * 1.5) }), (t) => ({ pitch: Math.sin(t * 6) }), () => ({ pitch: 1.4 }),
      (t, g) => ({ pitch: g.speed > 20 ? 0.7 : 0 }), (t, g) => ({ pitch: g.speed > 25 ? 1.2 : -0.6 }),
      (t) => ({ pitch: 0.7, back: Math.sin(t * 3) > 0 }),
    ];
    for (const way of ways) expect(fly(openGlide(0, 0, -19, 0), 40, way).y, String(way)).toBeLessThan(-30);
  });
  it('opened out of a terminal fall it pulls out within twenty metres and keeps the speed', () => {
    const g = openGlide(0, -50, -2, 0);
    let y = 0, t = 0;
    do { stepGlide(g, { yaw: 0, pitch: 0 }, 1 / 60); glideVelocity(g, v); y += v.y / 60; t += 1 / 60; } while (v.y < -6 && t < 5);
    expect(-y).toBeLessThan(20);
    expect(g.speed).toBeGreaterThan(24);
  });
  it('turns to where the player looks, banking into it', () => {
    const g = openGlide(0, 0, -19, 0);
    fly(g, 0.4, () => ({ yaw: 1.5, pitch: 0 }));
    expect(g.bank).toBeGreaterThan(0.5);
    fly(g, 3, () => ({ yaw: 1.5, pitch: 0 }));
    expect(g.heading).toBeCloseTo(1.5, 1);
    expect(Math.abs(g.bank)).toBeLessThan(0.05);
  });
  it('flies the same at 30, 60 and 144 frames a second', () => {
    const run = (hz) => { const g = openGlide(0, 0, -19, 0); return fly(g, 6, (t) => ({ pitch: t < 2 ? -1 : 0.5 }), hz); };
    const a = run(60);
    for (const hz of [30, 144]) { const b = run(hz); expect(Math.abs(b.y - a.y)).toBeLessThan(2.5); expect(Math.abs(b.d - a.d)).toBeLessThan(3); }
  });
  it('rising air lifts it, whatever the gaze', () => {
    const g = openGlide(0, 0, 0, 0);
    expect(fly(g, 5, () => ({ pitch: 0, updraft: 11 })).y).toBeGreaterThan(30);
  });
});
