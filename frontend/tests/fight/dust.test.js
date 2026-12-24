import { describe, expect, it } from 'vitest';
import { Dust, MOST } from '../../src/fight/dust.ts';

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
