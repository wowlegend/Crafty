import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { Cloak } from './cloak.ts';

/** A back, two legs and a cloak behind them. */
function wearer() {
  const root = new Object3D(), add = (name: string, to: Object3D, x: number, y: number, z: number) => { const o = new Object3D(); o.name = name; o.position.set(x, y, z); to.add(o); return o; };
  const hips = add('hips', root, 0, 0.93, 0), chest = add('chest', hips, 0, 0.35, 0);
  const legs = (['L', 'R'] as const).map((s, i) => { const t = add(`thigh_${s}`, hips, i ? -0.1 : 0.1, -0.05, 0); add(`foot_${s}`, add(`shin_${s}`, t, 0, -0.42, 0), 0, -0.4, 0); return t; });
  const columns = [0.2, 0, -0.2].map((x, c) => { let to = chest; return [0, 1, 2].map((i) => { to = add(`cloak_${c}${i}`, to, i ? 0 : x, i ? -0.3 : 0.05, i ? -0.02 : -0.18); return to.name; }); });
  const cloak = new Cloak(root, { columns, hems: [[0, -0.33, -0.02], [0, -0.33, -0.02], [0, -0.33, -0.02]] });
  const end = (c: number) => root.getObjectByName(`cloak_${c}2`)!.localToWorld(new Vector3(0, -0.33, -0.02));
  return {
    root, legs, end,
    go(seconds: number, each: (t: number) => void = () => {}, dt = 1 / 60) {
      for (let t = 0; t < seconds; t += dt) {
        each(t);
        for (const n of columns.flat()) root.getObjectByName(n)!.quaternion.identity();
        root.updateMatrixWorld(true);
        cloak.step(dt);
        root.updateMatrixWorld(true);
      }
    },
  };
}

describe('a cloak', () => {
  it('hangs behind the heels of one who stands', () => {
    const w = wearer();
    w.go(3);
    for (const c of [0, 1, 2]) { const e = w.end(c); expect(e.y, 'near the ground').toBeLessThan(0.5); expect(e.z, 'behind').toBeLessThan(-0.05); }
  });
  it('streams out behind a run and comes down after it', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20, 1 / 6]) {
      const w = wearer();
      let most = 0, sum = 0, n = 0;
      w.go(3, (t) => { if (t > 1) { sum += w.root.position.z - w.end(1).z; n++; } w.root.position.z += 8 * dt; most = Math.max(most, w.end(1).y); }, dt);
      expect(sum / n, `${1 / dt} a second`).toBeGreaterThan(0.45);
      expect(most, `${1 / dt} a second: no higher than the waist`).toBeLessThan(1.05);
      w.go(3, undefined, dt);
      expect(w.root.position.z - w.end(1).z).toBeLessThan(0.42);
    }
  });
  it('trails a steady run without a buzz, however long the frames are', () => {
    for (const every of [[1 / 60], [1 / 120], [1 / 144], [1 / 45], [1 / 60, 1 / 50, 1 / 75]]) {
      const w = wearer();
      let last = NaN, way = 0, n = 0;
      for (let t = 0, k = 0; t < 4; k++) {
        const dt = every[k % every.length]!;
        t += dt;
        w.root.position.z += 14 * dt;
        w.go(dt / 2, undefined, dt);
        const z = w.end(1).z - w.root.position.z;
        if (t > 3) { way += Math.abs(z - last); n++; }
        last = z;
      }
      expect(way / n, `metres its hem jumps from frame to frame, at ${every.map((dt) => Math.round(1 / dt))} a second`).toBeLessThan(0.008);
    }
  });
  it('stays off a leg that swings back into it, at any frame rate', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 24]) {
      const w = wearer();
      w.go(2, (t) => { w.legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 9 + i * Math.PI) * 0.9; }); w.root.position.z += 4 * dt; }, dt);
      const heel = w.root.getObjectByName('foot_L')!.getWorldPosition(new Vector3());
      for (const c of [0, 1, 2]) { const e = w.end(c); expect(Number.isFinite(e.x)).toBe(true); expect(e.distanceTo(heel)).toBeGreaterThan(0.06); }
    }
  });
  it('is not dragged across the world when its wearer is put somewhere else', () => {
    const w = wearer();
    w.go(1);
    w.root.position.set(80, 3, -40);
    w.go(0.1);
    expect(w.end(1).distanceTo(w.root.position)).toBeLessThan(1);
  });
});
