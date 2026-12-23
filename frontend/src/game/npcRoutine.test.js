import { describe, it, expect } from 'vitest';
import { HUB_NPC_ANCHORS } from '../world/hubLayout.js';
import { routinePositionInto, npcFollowT, turnToward } from './npcRoutine.ts';

const at = (x, z, t, isDay = true) => ({ ...routinePositionInto({ x: 0, z: 0 }, x, z, t, isDay) });

describe('a neighbour\'s day', () => {
  it('works at the post for most of each round, then laps it and comes back, never far and never faster than a stroll', () => {
    let home = 0;
    let far = 0;
    let fastest = 0;
    const step = 0.25;
    for (let t = 0; t < 58; t += step) {
      const p = at(8, -7, t);
      const q = at(8, -7, t + step);
      const d = Math.hypot(p.x - 8, p.z + 7);
      if (d < 0.01) home += step;
      far = Math.max(far, d);
      fastest = Math.max(fastest, Math.hypot(q.x - p.x, q.z - p.z) / step);
    }
    expect(home).toBeGreaterThan(30);
    expect(home).toBeLessThan(50);
    expect(far).toBeGreaterThan(2);
    expect(far).toBeLessThan(4);
    expect(fastest).toBeLessThan(1.2);
  });

  it('stays home at night, whatever the hour', () => {
    for (const t of [0, 45, 50, 500]) expect(at(10, -4, t, false)).toEqual({ x: 10, z: -4 });
  });

  it('no two hub neighbours set off together', () => {
    // The moment each leaves the post, and the gaps between those moments round the 58 s clock.
    const out = (x, z, t) => { const p = at(x, z, t); return Math.hypot(p.x - x, p.z - z) > 0.3; };
    const leaves = ([x, z]) => { for (let t = 0; t < 58; t += 0.25) if (out(x, z, t) && !out(x, z, t - 0.25 + 58)) return t; return NaN; };
    const starts = HUB_NPC_ANCHORS.map((a) => leaves(a.pos)).sort((a, b) => a - b);
    starts.forEach((s, i) => expect((starts[(i + 1) % starts.length] - s + 58) % 58).toBeGreaterThan(5));
  });
});

describe('following it', () => {
  it('closes by time, not by frame: two half steps make one whole, and a frozen world holds them', () => {
    const half = npcFollowT(1 / 60);
    expect(1 - (1 - half) ** 2).toBeCloseTo(npcFollowT(1 / 30), 9);
    expect(npcFollowT(0)).toBe(0);
  });

  it('turns the short way round', () => {
    expect(turnToward(3, -3, 0.5)).toBeGreaterThan(3);
    expect(turnToward(0.2, -0.2, 1)).toBeCloseTo(-0.2, 9);
  });
});
