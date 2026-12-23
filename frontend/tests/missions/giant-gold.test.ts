import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeSkyFrame } from '../../src/render/mood.js';
import { makeGold } from '../../src/missions/giant/gold.ts';

const file = () => { const b = gunzipSync(readFileSync('src/missions/giant/model/gold.bin.gz')); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const make = () => { const bone = new THREE.Bone(); return makeGold(file(), new THREE.Skeleton([bone]), () => 0); };
const fronts = (g: Awaited<ReturnType<typeof make>>) => ((g.mesh.material as THREE.ShaderMaterial).uniforms.front!.value as THREE.Vector4).toArray();

describe('gold in the giant\'s cracks', () => {
  it('is a net on the shell and both claws, with a share for every crystal', async () => {
    const { geometry } = (await make()).mesh, look = geometry.getAttribute('gold'), at = geometry.getAttribute('position'), count = [0, 0, 0, 0];
    for (let i = 0; i < look.count; i++) count[Math.round(look.getW(i) * 3)]!++;
    for (const n of count) expect(n / look.count).toBeGreaterThan(0.08);
    expect(Math.max(...geometry.index!.array)).toBeLessThan(at.count);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.y, 'from the crown').toBeGreaterThan(15);
    expect(geometry.boundingBox!.max.x, 'to the cliffs').toBeGreaterThan(20);
  });

  it('is there at once for a giant met half mended, then runs for three seconds and drains when it wakes', async () => {
    const g = await make();
    g.run(2, 0);
    const [a, b, c] = fronts(g);
    expect([a, b]).toEqual([b, a]); expect(a).toBeGreaterThan(1); expect(c).toBe(0);
    for (let i = 0; i < 30; i++) g.run(3, 0.05);
    expect(fronts(g)[2], 'half way after half the time').toBeGreaterThan(0.4); expect(fronts(g)[2]).toBeLessThan(0.8);
    for (let i = 0; i < 32; i++) g.run(3, 0.05);
    expect(fronts(g)[2]).toBe(a);
    for (let i = 0; i < 60; i++) g.run(0, 0.05);
    expect(fronts(g)).toEqual([0, 0, 0, 0]); expect(g.mesh.visible).toBe(false);
  });

  it('is brightest in full sun and never goes out by night', async () => {
    const g = await make(), level = () => (g.mesh.material as THREE.ShaderMaterial).uniforms.level!.value as number;
    g.light({ ...makeSkyFrame(), keyIntensity: 3.2, hemiIntensity: 1 }, 0, 0);
    const noon = level();
    g.light({ ...makeSkyFrame(), keyIntensity: 0.4, hemiIntensity: 0.3 }, 0, 0);
    expect(level() / noon).toBeGreaterThan(0.5); expect(level() / noon).toBeLessThan(0.75);
  });
});
