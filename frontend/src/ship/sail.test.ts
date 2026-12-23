import { describe, expect, it } from 'vitest';
import { headway, newHull, SAIL, stepSail, type HelmKeys, type Hull, type News, type Waters } from './sail.ts';
import { DRAFT } from './shipShape.js';

/** She must answer the wheel at once, never be lost to a shore, and be steady enough to stand on. */
const FLAT: Waters = { face: () => 28, depth: () => 20 };
const fresh = () => newHull({ x: 0, z: 0, yaw: 0 }, 28 - 0.05);
function sail(h: Hull, keys: HelmKeys | null, secs: number, w = FLAT, fps = 60, each?: (n: News, t: number) => void) {
  for (let i = 0; i < secs * fps; i++) { const n = stepSail(h, keys, w, 1 / fps); each?.(n, i / fps); }
  return h;
}

describe('sailing', () => {
  it('goes the way she points, turns the way she is asked, and stops when the wheel is let go', () => {
    const h = sail(fresh(), { go: true }, 6);
    expect(h.z).toBeLessThan(-60);
    expect(Math.abs(h.x)).toBeLessThan(0.01);
    expect(headway(h)).toBeGreaterThan(SAIL.top * 0.9);
    sail(h, { go: true, left: true }, 1.5);
    expect(h.yaw).toBeGreaterThan(0.4);
    const port = h.yaw;
    sail(h, { go: true, right: true }, 3);
    expect(h.yaw).toBeLessThan(port);
    sail(h, null, 9);
    expect(Math.hypot(h.vx, h.vz)).toBeLessThan(0.3);
  });

  it('answers within a third of a second: a turn can be seen, and so can the first push', () => {
    const h = sail(fresh(), { go: true }, 0.33);
    expect(headway(h)).toBeGreaterThan(1.5);
    const t = sail(fresh(), { go: true }, 4);
    const before = t.yaw;
    sail(t, { go: true, left: true }, 0.33);
    expect(t.yaw - before).toBeGreaterThan(0.03);
  });

  it('is the same ship at thirty frames a second and at a hundred and twenty', () => {
    const run = (fps: number) => sail(sail(fresh(), { go: true }, 4, FLAT, fps), { go: true, left: true }, 2, FLAT, fps);
    const slow = run(30), fast = run(120);
    expect(Math.hypot(slow.x - fast.x, slow.z - fast.z)).toBeLessThan(1);
    expect(Math.abs(slow.yaw - fast.yaw)).toBeLessThan(0.03);
  });

  it('catches a gust and leaps, once to a press', () => {
    const h = sail(fresh(), { go: true }, 5);
    expect(stepSail(h, { go: true, gust: true }, FLAT, 1 / 60).gust).toBe(true);
    sail(h, { go: true }, 1.2);
    expect(headway(h)).toBeGreaterThan(SAIL.top + 6);
    expect(stepSail(h, { go: true, gust: true }, FLAT, 1 / 60).gust, 'a second gust before the first is spent').toBe(false);
    let top = 0, leaps = 0, splash = 0;
    stepSail(h, { leap: true }, FLAT, 1 / 60);
    sail(h, {}, 3, FLAT, 60, (n) => { top = Math.max(top, h.y); if (n.leap) leaps++; splash = Math.max(splash, n.splash); });
    expect(top).toBeGreaterThan(29.5);
    expect(leaps).toBe(0);
    expect(splash).toBeGreaterThan(2);
    expect(Math.abs(h.y - 28)).toBeLessThan(0.3);
  });

  it('a shore stops her afloat, at any speed and from any side, and she can always back off it', () => {
    // A straight beach across her way: the ground comes up a metre in six.
    const beach: Waters = { face: () => 28, depth: (_x, z) => (z + 60) / 6 };
    for (const yaw of [0, 0.5, -0.9, 1.3]) for (const gust of [false, true]) {
      const h = newHull({ x: 0, z: 0, yaw }, 28);
      sail(h, { go: true }, 3, beach);
      if (gust) stepSail(h, { go: true, gust: true }, beach, 1 / 60);
      sail(h, { go: true }, 12, beach);
      expect(beach.depth(h.x, h.z), `yaw ${yaw}: her middle is over the sand`).toBeGreaterThan(DRAFT);
      const from = h.z;
      sail(h, { back: true }, 4, beach);
      expect(h.z - from, `yaw ${yaw}: she is stuck`).toBeGreaterThan(Math.abs(yaw) > 0.7 ? 1 : 4);
    }
  });

  it('a wall in the water, a dock or a rock, never ends up inside her', () => {
    const wall: Waters = { face: () => 28, depth: (x, z) => (Math.abs(x) < 2 && z < -30 && z > -36 ? -1 : 20) };
    const h = sail(fresh(), { go: true }, 10, wall);
    const boxed = [-8, -4, 0, 4, 7].some((lz) => { const s = Math.sin(h.yaw), c = Math.cos(h.yaw); return wall.depth(h.x + lz * s, h.z + lz * c) < 0; });
    expect(boxed).toBe(false);
  });
});
