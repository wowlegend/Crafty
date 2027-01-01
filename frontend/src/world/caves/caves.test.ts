import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeWorldNoise } from '../worldNoise.ts';
import { computeHeight } from '../heightAt.ts';
import { cavesNear, clearOf, homeCaves, liveShut, shutCaves, type Cave } from './where.ts';
import { floorAt, insideOf } from './shape.ts';
import { oreHere } from './ore.ts';
import { oreBeside, oreOnRay } from './strike.ts';
import { SPOT } from './ore.ts';

const SEEDS = [12345, 33614, 940422544];
const world = (seed: number) => makeWorldNoise(seed).noise2D;
afterEach(() => shutCaves([]));

describe('the caves of a world', () => {
  it.each(SEEDS)('three stand round home in world %i, each a way feet can walk to a hall with ore on its walls', (seed) => {
    const noise = world(seed), caves = homeCaves(noise);
    expect(caves.map((c) => c.id)).toEqual(['home0', 'home1', 'home2']);
    for (const c of caves) {
      const first = c.nodes[0], ground = computeHeight(noise, Math.round(first.x), Math.round(first.z)).baseHeight;
      expect(Math.abs(first.y - ground), 'its way in begins in the air or under the ground').toBeLessThan(2);
      // Down its middle, a step at a time: no wall across it, and no step higher than a hero's.
      let feet = floorAt(c, c.mouth.x, c.mouth.y + 1.5, c.mouth.z);
      for (let i = c.roof + 1; i < c.nodes.length - 1; i++) for (let t = 0; t < 1; t += 0.1) {
        const a = c.nodes[i - 1], b = c.nodes[i], x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, floor = floorAt(c, x, feet + 1.6, z);
        expect(insideOf(c, x, floor + 1, z), `node ${i} is walled off`).toBeGreaterThan(0.5);
        expect(Math.abs(floor - feet), `a step of ${(floor - feet).toFixed(2)} m by node ${i}`).toBeLessThan(0.6);
        feet = floor;
      }
      expect(c.veins.filter((v) => v.heart)).toHaveLength(1);
      for (const v of c.veins) expect(Math.abs(insideOf(c, v.x, v.y, v.z)), 'a vein off its wall').toBeLessThan(0.6);
    }
  });

  it('are the same for whoever asks', () => {
    const [a, b] = [homeCaves(world(77)), homeCaves(world(77))];
    expect(a.map(({ id, mouth }) => ({ id, mouth }))).toEqual(b.map(({ id, mouth }) => ({ id, mouth })));
  });

  it('keep nothing of the thousands of heights they were looked for among, or an hour of running fills a phone', () => {
    const set = Map.prototype.set, kept = new Set<Map<unknown, unknown>>();
    let asked = 0;
    const spy = vi.spyOn(Map.prototype, 'set').mockImplementation(function (this: Map<unknown, unknown>, k: unknown, v: unknown) { if (typeof v === 'number') { asked++; kept.add(this); } return set.call(this, k, v); });
    try { const noise = world(12345); for (let x = 0; x < 2000; x += 250) cavesNear(noise, x, 0, 100); } finally { spy.mockRestore(); }
    expect(asked, 'SETUP: none were asked for').toBeGreaterThan(5000);
    expect([...kept].reduce((n, m) => n + m.size, 0)).toBeLessThan(1000);
  });

  it('no two pieces of ore in a vein touch', () => {
    const c = homeCaves(world(12345))[0], v = c.veins.find((w) => w.heart)!, out = new Set<string>();
    for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) for (let z = -5; z <= 5; z++) {
      const at = [Math.floor(v.x) + x, Math.floor(v.y) + y, Math.floor(v.z) + z];
      if (oreHere(c.veins, at[0] + 0.5, at[1] + 0.5, at[2] + 0.5)) out.add(at.join());
    }
    expect(out.size).toBeGreaterThan(8);
    for (const k of out) { const [x, y, z] = k.split(',').map(Number); for (const n of [[x + 1, y, z], [x, y + 1, z], [x, y, z + 1]]) expect(out.has(n.join())).toBe(false); }
  });
});

describe('a world from before the caves', () => {
  const at = (c: Cave, i: number, up: number) => `${Math.floor(c.nodes[i].x)}_${Math.floor(c.nodes[i].y + up)}_${Math.floor(c.nodes[i].z)}`;
  it('keeps what it built and dug: a cave that would lie there gives way, and no other', () => {
    const noise = world(12345), [a, b, c] = homeCaves(noise);
    const shut = clearOf(noise, new Map([[at(a, a.gallery, 1), 5], [at(b, 2, 0), 0], ['4_60_4', 5], [at(c, c.hall, -30), 0]]));
    expect(shut.sort()).toEqual(['home0', 'home1']);
    shutCaves(shut);
    expect(homeCaves(noise).map((k) => k.id)).toEqual(['home2']);
    expect(cavesNear(noise, a.mouth.x, a.mouth.z, 5)).toHaveLength(0);
  });
  it('and so does one whose mine is a few metres off, whose player was left in it, or whose mouth would take the tree a house is in', () => {
    const noise = world(12345), [a] = homeCaves(noise), n = a.nodes[a.gallery], m = a.mouth, x = Math.round(m.x - a.into.x * 20), z = Math.round(m.z - a.into.z * 20), top = Math.round(computeHeight(noise, x, z).baseHeight);
    const deep = a.nodes[a.hall], off = Array.from({ length: 24 }, (_, k) => ({ x: Math.floor(deep.x + Math.cos(k / 3.8) * (deep.w + 6)), y: Math.floor(deep.y + 1), z: Math.floor(deep.z + Math.sin(k / 3.8) * (deep.w + 6)) }))
      .find((p) => insideOf(a, p.x + 0.5, p.y + 0.5, p.z + 0.5) < -4 && p.y < computeHeight(noise, p.x, p.z).baseHeight - 4)!;
    expect(clearOf(noise, new Map([[`${off.x}_${off.y}_${off.z}`, 0]])), 'a mine beside its hall').toEqual(['home0']);
    expect(clearOf(noise, new Map([[`${x}_${top + 6}_${z}`, 5]])), 'a floor among the leaves').toEqual(['home0']);
    const wx = Math.round(m.x - a.into.x * 6 - a.into.z * 14), wz = Math.round(m.z - a.into.z * 6 + a.into.x * 14);
    expect(clearOf(noise, new Map([[`${wx}_${Math.round(computeHeight(noise, wx, wz).baseHeight) + 1}_${wz}`, 5]])), 'a wall on the grass beside its mouth').toEqual([]);
    expect(clearOf(noise, new Map(), { x: n.x, y: n.y + 1, z: n.z })).toEqual(['home0']);
  });
  it('a new world shuts none, and a saved list is taken only for what it is', () => {
    expect(clearOf(world(12345), new Map())).toEqual([]);
    expect(liveShut(undefined)).toBeNull();
    expect(liveShut(['home1', '-3,12', 'home', '<b>', 4, null, '1,2,3'])).toEqual(['home1', '-3,12']);
  });
});

describe('a pick on ore', () => {
  it('meets the nearest that stands in its way, and none past its reach', () => {
    const spot = (x: number, y: number, z: number, block: number, cell: number) => [x, y, z, 0, 0, 1, block, cell, 1], chunks = new Map([['0_0', Float32Array.from([...spot(8, 40, 8, 11, 5), ...spot(8, 40, 3, 12, 6)])]]);
    expect(chunks.get('0_0')!.length % SPOT).toBe(0);
    const from = { x: 8, y: 40, z: 12 }, way = { x: 0, y: 0, z: -1 };
    expect(oreOnRay(from, way, 6, chunks)?.ore.block).toBe(11);
    expect(oreOnRay(from, way, 2, chunks)).toBeNull();
    expect(oreOnRay({ ...from, y: 42 }, way, 6, chunks)).toBeNull();
  });
  it('finds the one beside the bare rock that was struck, and none behind it or further off', () => {
    const chunks = new Map([['0_0', Float32Array.from([8, 40, 8, 0, 0, 1, 11, 5, 1])]]), way = { x: 0, y: 0, z: -1 };
    expect(oreBeside({ x: 9.2, y: 40.4, z: 8 }, way, chunks)?.block).toBe(11);
    expect(oreBeside({ x: 11, y: 40, z: 8 }, way, chunks)).toBeNull();
    expect(oreBeside({ x: 9.2, y: 40.4, z: 8 }, { x: 0, y: 0, z: 1 }, chunks), 'it looks the other way').toBeNull();
  });
});
