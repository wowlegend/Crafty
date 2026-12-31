import { describe, expect, it } from 'vitest';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { herdIn, homeHerd, Roaming, type Ground, type Herd } from './herds.ts';

const home: Herd = { key: '0_0', x: 0, z: 0, breed: 'lyrehorn' };
const flat: Ground = { height: () => 40, land: () => 40, open: () => true };
const far = [{ x: 900, z: 900, speed: 0 }];
const made = (ground = flat) => new Roaming(home, 40, makeSeededRandom('a herd'), ground);
const run = (h: Roaming, seconds: number, who: { x: number; z: number; speed: number }[] = far, each?: () => void) => { for (let i = 0; i < seconds * 30; i++) { h.step(1 / 30, who); each?.(); } };

describe('a herd', () => {
  it('feeds together, most of them with their heads down, and nobody slides over the ground', () => {
    const h = made();
    run(h, 12, far, () => { for (const b of h.beasts) if (b.gait === -1) expect(b.v).toBeLessThan(0.01); });
    expect(h.mode).toBe('graze');
    expect(h.beasts.filter((b) => b.graze > 0.5).length).toBeGreaterThan(h.beasts.length / 2);
    expect(Math.max(...h.beasts.map((b) => Math.hypot(b.x - h.x, b.z - h.z)))).toBeLessThan(30);
  });
  it('lets one who walks come nearer than one who runs, and lifts its heads first', () => {
    const h = made(), edge = Math.max(...h.beasts.map((b) => b.z));
    run(h, 2, [{ x: h.x, z: edge + 19, speed: 1.5 }]);
    expect(h.mode).toBe('graze');
    expect(h.beasts.filter((b) => b.graze > 0.5).length).toBeLessThan(4);
    run(h, 0.1, [{ x: h.x, z: edge + 19, speed: 6 }]);
    expect(h.mode).toBe('run');
  });
  it('runs from whoever scared it, all of it, and comes to rest again', () => {
    const h = made();
    run(h, 0.1, [{ x: 0, z: 30, speed: 7 }]);
    run(h, 5);
    expect(h.z).toBeLessThan(-20);
    expect(h.beasts.every((b) => b.v > 7 && b.gait > 0.9)).toBe(true);
    run(h, 30);
    expect(h.mode).toBe('graze');
    expect(h.beasts.every((b) => b.v < 1.2)).toBe(true);
  });
  it('parts round one who stands in its way', () => {
    const h = made(), at = { x: 0, z: -70, speed: 0 };
    h.run(Math.PI, 0, 40, 12);
    let nearest = 1e9;
    run(h, 9, [at], () => { for (const b of h.beasts) nearest = Math.min(nearest, Math.hypot(b.x - at.x, b.z - at.z)); });
    expect(nearest).toBeGreaterThan(1.1);
  });
  it('stands on the land after a run through trees and over banks, never up in the air or under the ground', () => {
    // A bank of five metres every forty, and trunks as high as a house all over it.
    const land = (_x: number, z: number) => 40 + 5 * Math.floor(z / 40), trunk = (x: number, z: number) => (Math.floor(x) % 5 === 0 && Math.floor(z) % 5 === 0 ? 8 : 0);
    const wood: Ground = { land, height: (x, z) => land(x, z) + trunk(x, z), open: () => true }, h = made(wood);
    for (let k = 0; k < 4; k++) { h.run(k * 1.7, h.x - 10, h.z - 10, 12); run(h, 30); }
    expect(h.beasts.map((b) => Math.abs(b.floor - land(b.x, b.z))).filter((d) => d > 1)).toEqual([]);
  });
  it('does not run into the water', () => {
    const shore: Ground = { height: () => 40, land: () => 40, open: (_x, z) => z > -60 }, h = made(shore);
    h.run(Math.PI, 0, 30, 16);
    let furthest = 0;
    run(h, 16, far, () => { furthest = Math.min(furthest, ...h.beasts.map((b) => b.z)); });
    expect(furthest).toBeGreaterThan(-68);
  });
  it('is found where there is room, on dry open land away from the village, and the same on every page', () => {
    const plain = () => ({ biome: 'savanna' as const, isWater: false, groundY: 40 }), all = [];
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const h = herdIn(i, j, 7, plain); if (h) all.push(h); expect(herdIn(i, j, 7, plain)).toEqual(h); }
    expect(all.length).toBeGreaterThan(45);
    expect(all.every((h) => Math.hypot(h.x, h.z) >= 130)).toBe(true);
    const first = homeHerd(7, (x) => ({ biome: x > 0 ? 'plains' : 'forest', isWater: x > 160, groundY: 40 }))!;
    expect(first.breed).toBe('horse');
    expect(Math.hypot(first.x, first.z)).toBeLessThan(240);
    expect(herdIn(1, 1, 7, () => ({ biome: 'forest', isWater: false, groundY: 40 }))).toBeNull();
    expect(herdIn(1, 1, 7, () => ({ biome: 'savanna', isWater: true, groundY: 27 }))).toBeNull();
  });
});
