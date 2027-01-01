import { describe, expect, it } from 'vitest';
import { headway, newHull, SAIL, SKY, stepSail, type HelmKeys, type Hull, type News, type Waters } from './sail.ts';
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

describe('on the air', () => {
  const SEA = 28, up = { go: true, leap: true, rise: true };
  /** Land from `from` metres ahead of her, as high as `high(how far in)` over the sea. */
  const land = (from: number, high: (d: number) => number): Waters => {
    const at = (_x: number, z: number) => SEA + (-z < from ? -20 : high(-z - from));
    return { face: () => SEA, depth: (x, z) => SEA - at(x, z), top: at };
  };
  const lift = (h: Hull, secs: number, w = FLAT, fps = 60) => { stepSail(h, up, w, 1 / fps); return sail(h, { go: true, rise: true }, secs, w, fps); };

  it('a leap held on to goes on up, she keeps the height she has, and comes down on the water when told to', () => {
    const h = lift(fresh(), 3);
    expect(h.sky).toBe(1);
    expect(h.y).toBeGreaterThan(SEA + 18);
    const high = h.y;
    sail(h, { go: true }, 6);
    expect(h.y).toBeGreaterThan(high);
    expect(h.y, 'let go she does not rise on').toBeLessThan(high + 6);
    expect(headway(h)).toBeGreaterThan(SAIL.top);
    let splash = 0;
    sail(h, { back: true }, 8, FLAT, 60, (n) => { splash = Math.max(splash, n.splash); });
    expect([h.sky, h.y < SEA + 1, splash > 1]).toEqual([0, true, true]);
  });

  it('a tap is a leap as it was, without the sail a held one too, and nobody at the wheel takes her up', () => {
    const tap = fresh(); stepSail(tap, { leap: true, rise: true }, FLAT, 1 / 60); sail(tap, {}, 3);
    const bare = fresh(); stepSail(bare, { leap: true }, FLAT, 1 / 60); sail(bare, { leap: false }, 3);
    expect([tap.sky, bare.sky, sail(fresh(), null, 2).sky]).toEqual([0, 0, 0]);
  });

  it('she goes up before a hill and over it, stops before a wall, and is never in the ground, at any speed', () => {
    for (const fps of [20, 60]) for (const [name, high, over] of [['a hill', (d: number) => Math.min(70, d * 0.6), true], ['a cliff', (d: number) => Math.min(60, d * 6), true], ['a spire', () => 400, false]] as const) {
      const h = lift(fresh(), 1.2, FLAT, fps), w = land(h.z * -1 + 160, high);
      let deepest = Infinity;
      for (let t = 0; t < 22; t += 1 / fps) { stepSail(h, { go: true, gust: true }, w, 1 / fps); deepest = Math.min(deepest, h.y - w.top!(h.x, h.z, h.y)); }
      expect(deepest, name).toBeGreaterThan(0);
      if (over) expect(h.y, name).toBeGreaterThan(SEA + high(1000) + 3);
      else expect(w.top!(h.x, h.z - 9, h.y), name).toBeGreaterThan(SEA);
    }
  });

  it('told to come down over land she hangs at a man\'s height, where one can step off, and with nobody aboard as well', () => {
    const plain = land(-1000, () => 5);
    for (const [keys, empty] of [[{ back: true }, false], [null, true]] as const) {
      const h = lift(fresh(), 3, plain);
      for (let i = 0; i < 60 * 20; i++) stepSail(h, keys, plain, 1 / 60, empty);
      expect(h.sky).toBe(1);
      expect(h.y - SEA - 5).toBeGreaterThan(1.5); expect(h.y - SEA - 5).toBeLessThan(3);
      const y = h.y; sail(h, null, 10, plain);
      expect(Math.abs(h.y - y)).toBeLessThan(0.3);
    }
  });

  it('rises no higher than her roof, nor into a rock that hangs over her', () => {
    const h = lift(fresh(), 40);
    expect(h.y).toBeGreaterThan(SKY.roof - 12); expect(h.y).toBeLessThan(SKY.roof + 0.5);
    const low: Waters = { ...FLAT, top: () => SEA, overhead: (b) => Math.max(0, 80 - b.y - 15.5) };
    expect(lift(fresh(), 12, low).y).toBeLessThan(80 - 15.5 - 1);
    // Where a roof comes down to the floor, as the great wave's does, she stops between the two.
    const roof = (z: number) => SEA + 60 + z * 0.5, hole: Waters = { ...FLAT, top: () => SEA + 3, overhead: (b) => Math.min(roof(b.z) - b.y - 15.5, roof(b.z - 10) - b.y - 8), ahead: (b) => Math.max(0, b.z - (b.y + 14 - SEA - 60) * 2) }, b = lift(fresh(), 2, hole);
    for (let i = 0; i < 60; i++) { sail(b, { go: true }, 0.5, hole); expect(b.y, `${i}`).toBeGreaterThan(SEA + 2.5); expect(hole.overhead!(b), `${i}`).toBeGreaterThan(-1); }
  });
});
