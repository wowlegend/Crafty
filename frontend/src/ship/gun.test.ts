import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fire, loadGun, onBlast, setTargets, stepGun } from './gun.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { seaHere } from '../sea/seaHere.js';

const open = seaHere() as { x: number; z: number };
const at = { x: open.x, y: SEA_LEVEL, z: open.z, yaw: 0 };
loadGun({ hull: () => at, onShip: (p, out) => out.set(at.x + p.x, at.y + p.y, at.z + p.z) });
afterEach(() => setTargets([]));

describe('the bow gun', () => {
  it.each([60, 20, 5, 2])('hits what it is aimed at with %i frames a second', (fps) => {
    // A lamp high over the water: nothing behind it would stop a ball that went through.
    const lamp = { x: at.x + 6, y: SEA_LEVEL + 19, z: at.z - 62 };
    setTargets([{ ...lamp, meets: (p) => Math.hypot(p.x - lamp.x, p.y - lamp.y, p.z - lamp.z) < 2.2 }]);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(at.x, SEA_LEVEL + 8, at.z + 20);
    camera.lookAt(lamp.x, lamp.y, lamp.z);
    camera.updateMatrixWorld();
    const landed: number[] = [], off = onBlast((p) => landed.push(Math.hypot(p.x - lamp.x, p.y - lamp.y, p.z - lamp.z)));
    for (let i = 0; i < 2 * fps; i++) stepGun(1 / fps, camera, true);
    expect(fire()).toBe(true);
    for (let i = 0; i < 4 * fps && !landed.length; i++) stepGun(1 / fps, camera, true);
    off();
    expect(landed).toHaveLength(1);
    expect(landed[0]).toBeLessThan(2.3);
  });
});
