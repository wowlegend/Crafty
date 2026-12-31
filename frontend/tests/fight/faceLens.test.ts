import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bestWay, lensOn } from '../../src/player/faceLens.ts';

const project = (at: { x: number; y: number; z: number }, l: ReturnType<typeof lensOn>, aspect: number) => {
  const camera = new PerspectiveCamera(l.fov, aspect, 0.05, 100);
  camera.rotation.order = 'YXZ';
  camera.position.set(l.x, l.y, l.z); camera.rotation.set(l.pitch, l.yaw, 0);
  camera.updateMatrixWorld();
  const p = new Vector3(at.x, at.y, at.z).project(camera);
  return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
};

describe('the lens on the bag page', () => {
  it.each([
    ['a laptop', 1.6, { x: 0.09, y: 0.1, w: 0.2, h: 0.7 }], ['an upright phone', 0.46, { x: 0.18, y: 0.1, w: 0.64, h: 0.25 }],
    ['a phone on its side', 2.16, { x: 0.07, y: 0.16, w: 0.14, h: 0.68 }],
  ] as const)('has the hero whole in the page\'s window, on %s', (_name, aspect, win) => {
    const soles = { x: 12, y: 30, z: -4 };
    for (const yaw of [0, 1.3, 2.9, -2]) {
      const eye = { x: 12 + Math.sin(yaw) * 5, y: 31.9, z: -4 + Math.cos(yaw) * 5 }, l = lensOn(eye, { ...soles, y: 31 }, win, aspect);
      const middle = project({ ...soles, y: 31 }, l, aspect), head = project({ ...soles, y: 31.95 }, l, aspect), feet = project(soles, l, aspect);
      expect(middle.x).toBeCloseTo(win.x + win.w / 2, 3);
      expect(middle.y).toBeCloseTo(win.y + win.h / 2, 3);
      expect(head.y).toBeGreaterThan(win.y - 0.02);
      expect(feet.y).toBeLessThan(win.y + win.h + 0.02);
      // And they fill it one way or the other.
      const tall = (feet.y - head.y) / win.h;
      expect(tall).toBeGreaterThan(aspect > 1 ? 0.45 : 0.8);
    }
  });
  it('stands where there is room, with the sun behind it', () => {
    const wall = (yaw: number) => (Math.cos(yaw) > 0.2 ? 1 : 9); // a wall before them
    expect(Math.cos(bestWay(0, { x: 0, y: -1, z: 0 }, 5, wall).yaw)).toBeLessThan(0.2);
    expect(Math.sin(bestWay(0, { x: 1, y: 0.6, z: 0 }, 5, () => 9).yaw)).toBeGreaterThan(0.8);
    expect(bestWay(0, { x: 0, y: -1, z: 0 }, 5, () => 9).yaw).toBe(0); // by night, from where they look
    expect(bestWay(0, { x: 0, y: -1, z: 0 }, 5, (_yaw, rise) => (rise > 0.3 ? 9 : 1)).far).toBe(5); // over a bank
    expect(Math.cos(bestWay(0, { x: 0, y: -1, z: 0 }, 5, () => 9, (yaw) => Math.cos(yaw) > 0.5).yaw)).toBeLessThan(0.5); // nor with one before their legs
  });
});
