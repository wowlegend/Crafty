// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { placeAtHit } from '../../src/world/placeAtHit.js';
import { placeTarget } from '../../src/world/buildTarget.js';
import { setSmoothGround } from '../../src/world/smoothHit.js';
import { surfaceBlockAt } from '../../src/world/climate.js';

// The cell a right click fills is the one the build ray hands out, on a cube's face and on a slope.

const slope = () => ({
  hitPoint: new THREE.Vector3(-99.5, surfaceBlockAt(-100, -27).surfaceY + 0.89, -26.69),
  normal: { x: -0.73, y: 0.68, z: -0.06 },
  direction: new THREE.Vector3(0, -0.84, -0.54),
});

let sent;
const editCells = (edit, done) => { sent.push(...edit.cells.map((c) => `${c.x}_${c.y}_${c.z}`)); done(edit.cells.map((_, i) => i)); };

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState((s) => ({ addNotification: () => {}, worldBlocks: new Map(), chests: new Map(), selectedBlock: 'grass',
    inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, grass: 64 } } }));
  sent = [];
});
afterEach(() => {
  setSmoothGround(false);
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('the place cell', () => {
  it('on a smooth slope is the air cell over the ground, not the solid cell 0.01 m out from the hit', () => {
    setSmoothGround(true);
    const top = surfaceBlockAt(-100, -27).surfaceY;
    expect(Math.floor(slope().hitPoint.y + slope().normal.y * 0.01), 'SETUP: the cube rule no longer names the solid cell').toBe(top);
    expect(placeTarget(slope().hitPoint, slope().normal, slope().direction, new Map())).toEqual({ x: -100, y: top + 1, z: -27 });
  });

  it('is the cell the right click fills', async () => {
    setSmoothGround(true);
    const h = slope();
    const want = placeTarget(h.hitPoint, h.normal, h.direction, useGameStore.getState().worldBlocks);
    expect(await placeAtHit(h, { editCells })).toBe(1);
    expect(sent).toEqual([`${want.x}_${want.y}_${want.z}`]);
  });

  it('on a cube face is the cell 0.01 m out along the normal, and with no normal back along the ray', () => {
    const top = { hitPoint: new THREE.Vector3(10.5, 20, 10.5), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -3, 0) };
    expect(placeTarget(top.hitPoint, top.normal, top.direction, new Map())).toEqual({ x: 10, y: 20, z: 10 });
    expect(placeTarget(top.hitPoint, null, top.direction, new Map())).toEqual({ x: 10, y: 20, z: 10 });
  });
});
