import { describe, expect, it } from 'vitest';
import { Dust, MOST } from '../../src/fight/dust.ts';
import { Effects } from '../../src/fight/effects.ts';
import { coverMap } from '../../src/render/coverMap.ts';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.ts';

const billow = (life = 1) => ({ x: 1, y: 2, z: 3, vx: 1, vy: 0, vz: 0, drag: 5, from: 0.2, to: 0.6, colour: 0xb8a67e, thick: 0.8, life });
/** How many of them the card would draw at the cloud's own time. */
const seen = (d) => {
  const { aFrom, aLook } = d.mesh.geometry.attributes, now = d.mesh.material.uniforms.uTime.value;
  return d.mesh.visible ? Array.from({ length: MOST }, (_, i) => now >= aFrom.getW(i) && now - aFrom.getW(i) < aLook.getW(i)).filter(Boolean).length : 0;
};

describe('dust', () => {
  it('is drawn while it lives and costs nothing after', () => {
    const d = new Dust();
    d.step(0.016); expect(d.mesh.visible).toBe(false);
    for (let i = 0; i < 5; i++) d.throw(billow(), i / 5);
    d.step(0.016); expect(seen(d)).toBe(5);
    d.step(1.2); expect(d.mesh.visible).toBe(false);
  });
  it('gives the oldest up when there is too much of it', () => {
    const d = new Dust();
    for (let i = 0; i < MOST + 9; i++) d.throw(billow(), 0.5);
    d.step(0.016); expect(seen(d)).toBe(MOST);
  });
  it('does not come back when its clock starts over', () => {
    const d = new Dust();
    d.step(299); d.throw(billow(), 0.5); d.step(0.5); expect(seen(d)).toBe(1);
    d.step(2); // it is gone, and the clock is back at nothing
    for (let i = 0; i < 40; i++) { d.throw(billow(), 0.5); d.step(10); expect(seen(d)).toBe(0); }
    d.throw(billow(), 0.5); d.step(0.1); expect(seen(d)).toBe(1);
  });
});

describe('a slam', () => {
  it('lays the meadow it lands on low, and not one over the cave it lands in or under the roof it lands on', () => {
    const n = CHUNK_SIZE * CHUNK_SIZE, four = (v) => new Uint8Array(n * 4).fill(v);
    coverMap.sync({ version: 1, chunks: new Map([['0_0', { tile: { height: new Float32Array(n).fill(50), shape: four(160), tip: four(90), root: four(90), mat: four(0), wild: four(0), bloom: four(0) } }]]) });
    const fx = new Effects(), stood = coverMap.tall(8, 8);
    for (const y of [20, 56]) { fx.shock({ x: 8, y, z: 8 }, 3, () => y); expect(coverMap.tall(8, 8)).toBe(stood); }
    fx.shock({ x: 8, y: 50, z: 8 }, 3, () => 50);
    expect(coverMap.tall(8, 8)).toBeLessThan(0.2);
  });
});
