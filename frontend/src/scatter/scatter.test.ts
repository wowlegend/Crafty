import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLOCK_ID } from '../world/blockIds.ts';
import { createGroundIndex, OFF_SEAM } from '../world/groundIndex.ts';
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
  it('water thrown up falls back into it', () => {
    const s = made();
    s.splash(0, 0, 0, 1);
    run(s, 0.1);
    expect(quads(s)).toBeGreaterThan(20);
    run(s, 2.5);
    expect(quads(s)).toBe(0);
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

describe('underground', () => {
  // Solid from y 0 to 12 over eleven metres square, but for a passage two high along x at y 4 and 5.
  const hill = (dug: readonly (readonly [number, number, number])[]) => {
    const land = createGroundIndex(), gone = new Set(dug.map(String));
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let y = 0; y <= 12; y++) if (!(z === 0 && x < 1 && (y === 4 || y === 5)) && !gone.has(String([x, y, z]))) land.addCell(x, y, z);
    return (x: number, z: number, y: number) => { const g = land.floorAt(x - OFF_SEAM, z - OFF_SEAM, y, 0, 0); return g !== null && Number.isFinite(g) ? g : null; };
  };
  const where = (s: Scatter) => { const m = new THREE.Matrix4(); return Array.from({ length: s.chips.live }, (_, i) => { s.chips.mesh.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); }); };
  it('the pieces of a wall stay in the passage, whether or not the land has been made again without it', () => {
    for (const dug of [[], [[1, 4, 0]]] as const) {
      const s = new Scatter(hill(dug));
      s.breakUp(BLOCK_ID.stone, '#888888', 1, 4, 0);
      for (let k = 0; k < 6; k++) {
        run(s, 0.15);
        for (const p of where(s)) {
          expect(p.y).toBeGreaterThan(3.99);
          expect(p.y).toBeLessThan(6.6);
        }
      }
    }
  });
  it('burning ground burns on the floor of it and not on the hill', () => {
    const s = new Scatter(hill([]));
    for (let i = 0; i < 40; i++) { s.fires([{ id: 1, pos: { x: -2, y: 4, z: 0.5 }, radius: 2.5, expiresAt: 9 }], 1 / 60); s.step(1 / 60, sight); }
    const at = s.light.mesh.geometry.getAttribute('position');
    expect(quads(s)).toBeGreaterThan(12);
    for (let i = 0; i < quads(s) * 4; i++) { expect(at.getY(i)).toBeGreaterThan(1.5); expect(at.getY(i)).toBeLessThan(9); }
  });
  it('crumbs of a block set down lie round it, not on it', () => {
    const land = createGroundIndex();
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) land.addCell(x, 0, z);
    land.addCell(0, 1, 0);
    const s = new Scatter((x, z, y) => { const g = land.floorAt(x - OFF_SEAM, z - OFF_SEAM, y, 0, 0); return g !== null && Number.isFinite(g) ? g : null; });
    s.settle({ x: 0.5, y: 1.5, z: 0.5 }, BLOCK_ID.wood, '#8b6b43');
    run(s, 0.6);
    expect(where(s).length).toBeGreaterThan(3);
    for (const p of where(s)) { expect(p.y).toBeLessThan(1.4); expect(Math.max(Math.abs(p.x - 0.5), Math.abs(p.z - 0.5))).toBeGreaterThan(0.5); }
  });
});

describe('a piece that goes', () => {
  it('leaves the others as they were', () => {
    const s = made(), m = new THREE.Matrix4(), at = new THREE.Vector3(), own = (s.chips as unknown as { chips: { x: number; z: number }[] }).chips;
    s.breakUp(BLOCK_ID.stone, '#888888', 0, 0, 0);
    let last = s.chips.live, went = 0;
    for (let t = 0; t < 2.6 && s.chips.live; t += 1 / 60) {
      const full = s.chips.live;
      s.step(1 / 60, sight);
      if (s.chips.live < full) went++;
      for (let i = 0; i < s.chips.live; i++) { s.chips.mesh.getMatrixAt(i, m); at.setFromMatrixPosition(m); expect(at.x).toBeCloseTo(own[i].x, 4); expect(at.z).toBeCloseTo(own[i].z, 4); }
      last = s.chips.live;
    }
    expect([went > 3, last]).toEqual([true, 0]);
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
