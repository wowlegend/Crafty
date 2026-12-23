import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLOCK_ID } from '../world/blockIds.ts';
import { Scatter } from './scatter.ts';
import { stuffOf } from './stuff.ts';

const camera = new THREE.PerspectiveCamera();
camera.position.set(0, 1.7, 6);
const sight = { camera, day: 1, out: 1 };
const made = (floor = 0) => { let n = 7; return new Scatter(() => floor, () => { n = (n * 16807) % 2147483647; return n / 2147483647; }); };
const run = (s: Scatter, seconds: number, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) s.step(dt, sight); };
const quads = (s: Scatter) => (s.light.mesh.visible ? s.light.mesh.geometry.drawRange.count / 6 : 0);

describe('what flies about', () => {
  it('is in the frame only while something is in the air', () => {
    const s = made();
    run(s, 0.1);
    expect([quads(s), s.chips.mesh.visible]).toEqual([0, false]);
    for (const kind of ['physical', 'fireball', 'iceball', 'lightning', 'arcane'] as const) {
      s.burst({ x: 0, y: 1, z: 0 }, '#ff7a24', 40, kind);
      run(s, 0.05);
      expect(quads(s), kind).toBeGreaterThan(8);
      run(s, 3);
      expect(quads(s), `${kind} hangs in the air`).toBe(0);
    }
  });
  it('has a bound, however much happens at once', () => {
    const s = made();
    for (let i = 0; i < 40; i++) s.burst({ x: i, y: 1, z: 0 }, '#ffffff', 200, 'fireball');
    for (let i = 0; i < 40; i++) s.breakUp(BLOCK_ID.stone, '#888888', i, 0, 0);
    run(s, 0.05);
    expect(s.live).toBeLessThanOrEqual(840);
    expect(quads(s)).toBeLessThanOrEqual(1500);
    run(s, 4);
    expect(s.live).toBe(0);
  });
});

describe('a broken block', () => {
  it('falls into pieces that come to rest on the ground, whatever the frame rate, and are gone in a few seconds', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 8]) for (const block of [BLOCK_ID.dirt, BLOCK_ID.wood, BLOCK_ID.leaves]) {
      const s = made(3), m = new THREE.Matrix4(), p = new THREE.Vector3();
      s.breakUp(block, '#8b6b43', 0, 3, 0);
      run(s, 0.9, dt);
      expect(s.chips.live).toBeGreaterThan(5);
      for (let i = 0; i < s.chips.live; i++) {
        s.chips.mesh.getMatrixAt(i, m);
        expect(p.setFromMatrixPosition(m).y, `${block} at ${dt}`).toBeGreaterThanOrEqual(3);
        expect(Math.hypot(p.x - 0.5, p.z - 0.5)).toBeLessThan(4);
      }
      run(s, 3, dt);
      expect(s.chips.live).toBe(0);
    }
  });
  it('is made of its own stuff: wood splinters, leaves are thin, ore glitters among grey stone', () => {
    const [w, , l] = [stuffOf(BLOCK_ID.wood, '#8b6b43'), 0, stuffOf(BLOCK_ID.leaves, '#4c8a34')], gold = stuffOf(BLOCK_ID.gold, '#ffd24a');
    expect(w.shape[2] / w.shape[0]).toBeGreaterThan(4);
    expect(l.shape[1]).toBeLessThan(0.1);
    expect(gold.gleam).toBe('#ffd24a');
    expect(gold.colours.length).toBeGreaterThan(2);
  });
});

describe('burning ground', () => {
  it('burns while its zone lives, stays black for a while after, and is then clean', () => {
    const s = made(), zones = [{ id: 1, pos: { x: 0, y: 0, z: 0 }, radius: 2.5, expiresAt: 9 }];
    const go = (seconds: number, z: typeof zones) => { for (let t = 0; t < seconds; t += 1 / 60) { s.fires(z, 1 / 60); s.step(1 / 60, sight); } };
    go(1, zones);
    expect(quads(s)).toBeGreaterThan(20);
    go(4, []);
    expect(quads(s), 'the ground it burnt').toBe(9);
    go(14, []);
    expect(quads(s)).toBe(0);
  });
});
