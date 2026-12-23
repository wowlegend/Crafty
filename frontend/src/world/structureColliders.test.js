import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { solidBoxes, createLandmarkColliders, createHearthColliders, makeStructureProbe, modelCollider, LAND_ONLY } from './structureColliders.js';
import { WALL_FOOT_Y, WALL_TOP_Y } from './StructureColliders.jsx';
import { createGroundIndex } from './groundIndex.js';
import { outpostWalls, LODGE, HUB_BUILDINGS, HUB_FOOT_Y } from './hubLayout.js';
import { HEARTH_BRAZIER } from './homeAnchor.js';
import { mobGridsAt, findLocalPath, clampMove, snapMob, cellCentre, gridOrigin } from '../game/localPath.js';
import { steerGoalCell } from '../game/mobSteering.js';
import { spawnGroundAt, floorUnderPoint } from '../game/mobFloor.js';
import { castRayNearest } from './buildRay.js';
import { landmarkAt } from './shrines.js';

beforeAll(() => RAPIER.init());

const sites = (type) => {
  for (let r = 0; r < 60; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const s = landmarkAt(i, j);
    if (s && s.type === type) return s;
  }
  throw new Error('no such landmark in this world');
};

describe('towers, arches and buildings are solid to the player, and not ground', () => {
  let world;
  beforeEach(() => {
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, 9.5, 0)); // land, its top at 10
  });
  const down = (x, z, groups) => {
    const hit = world.castRay(new RAPIER.Ray({ x, y: 300, z }, { x: 0, y: -1, z: 0 }), 400, true, undefined, groups);
    return hit && 300 - hit.timeOfImpact;
  };

  it('an arch is stood on by a body, and under it the ground is still the land', () => {
    const s = sites(1);
    const c = createLandmarkColliders(world, RAPIER);
    c.at({ x: s.worldX + 30, y: 60, z: s.worldZ });
    world.step();
    const top = Math.max(...solidBoxes(s).map((b) => b.y + b.hy));
    expect(down(s.worldX, s.worldZ)).toBeCloseTo(top, 3);
    expect(down(s.worldX, s.worldZ, LAND_ONLY)).toBeCloseTo(10, 3);
    const ray = new RAPIER.Ray({ x: s.worldX, y: 300, z: s.worldZ }, { x: 0, y: -1, z: 0 });
    expect(300 - castRayNearest(world, ray, 400, undefined, undefined, undefined, undefined, LAND_ONLY).timeOfImpact).toBeCloseTo(10, 3);
    c.at({ x: s.worldX + 3000, y: 60, z: s.worldZ + 3000 });
    world.step();
    expect(down(s.worldX, s.worldZ)).toBeCloseTo(10, 3);
  });
  it('a shrine is open where its trial is fought, and closed above', () => {
    const s = sites(0);
    const low = Math.min(...solidBoxes(s).map((b) => b.y - b.hy));
    expect(low).toBeGreaterThanOrEqual(s.surfaceY + 4);
  });
  it('stone never closes on a player who stands in it, and does once they step out', () => {
    const s = sites(1);
    const c = createLandmarkColliders(world, RAPIER);
    c.at({ x: s.worldX - 5, y: s.surfaceY + 2, z: s.worldZ });
    expect(world.colliders.len()).toBe(1);
    c.at({ x: s.worldX - 5, y: s.surfaceY + 2, z: s.worldZ + 6 });
    expect(world.colliders.len()).toBeGreaterThan(1);
  });
  it('a building is solid where it is drawn, its turn included', () => {
    const g = new THREE.BoxGeometry(6, 4, 1).translate(3, 2, 0);
    modelCollider(world, RAPIER, g, [20, 10, -8], 0.7);
    world.step();
    const drawn = new THREE.Object3D();
    drawn.position.set(20, 10, -8);
    drawn.rotation.set(0, 0.7, 0);
    drawn.updateMatrixWorld();
    const tip = new THREE.Vector3(5.5, 0, 0).applyMatrix4(drawn.matrixWorld);
    expect(down(tip.x, tip.z)).toBeCloseTo(14, 3);
  });
});

describe('the buildings at home stand in everyone\'s way', () => {
  it('a player who walks from the start to the lodge meets its wall, and its roof carries them', () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    createHearthColliders(world, RAPIER).at({ x: 0, y: 52.4, z: 0 });
    world.step();
    const toLodge = new RAPIER.Ray({ x: 0, y: 53, z: 0 }, { x: -Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 });
    expect(world.castRay(toLodge, 20, true)?.timeOfImpact).toBeCloseTo(Math.SQRT2, 3);
    expect(world.castRay(toLodge, 20, true, undefined, LAND_ONLY), 'the lodge answers a query about the ground').toBeNull();
    const down = new RAPIER.Ray({ x: LODGE.pos[0], y: 80, z: LODGE.pos[1] }, { x: 0, y: -1, z: 0 });
    expect(80 - world.castRay(down, 80, true).timeOfImpact).toBeGreaterThan(HUB_FOOT_Y + 3);
  });

  it('a fall that rises inside the lodge can walk out of it, and it shuts behind them', () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 }), hearth = createHearthColliders(world, RAPIER);
    hearth.at({ x: 0, y: 52.4, z: 0 });
    const shut = world.colliders.len();
    expect(shut, 'SETUP: the lodge is not solid').toBeGreaterThan(3);
    hearth.at({ x: LODGE.pos[0], y: HUB_FOOT_Y + 4.3, z: LODGE.pos[1] });
    expect(world.colliders.len(), 'it opened under a player on its roof').toBe(shut);
    hearth.at({ x: LODGE.pos[0] - 1, y: 52.4, z: LODGE.pos[1] });
    expect(world.colliders.len()).toBe(0);
    hearth.at({ x: LODGE.pos[0] - 4, y: 52.4, z: LODGE.pos[1] });
    expect(world.colliders.len()).toBe(shut);
  });

  it('a spell is stopped by a house, an arch and a shrine\'s pillar, and by nothing else', () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    createHearthColliders(world, RAPIER).at({ x: 0, y: 52.4, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 5, 5).setTranslation(-0.5, 53, -2.5)); // the land's, or a mission's: not this probe's
    const arch = sites(1), spire = sites(0);
    const c = createLandmarkColliders(world, RAPIER);
    for (const s of [arch, spire]) {
      c.at({ x: s.worldX + 40, y: 90, z: s.worldZ });
      world.step();
      const met = makeStructureProbe(world, RAPIER);
      for (const b of solidBoxes(s)) expect(met({ x: b.x - b.hx - 30, y: b.y, z: b.z }, b), `a box of the ${s.type ? 'arch' : 'shrine'}`).toBeLessThanOrEqual(30 + 1e-3);
      expect(met({ x: s.worldX - 30, y: 250, z: s.worldZ }, { x: s.worldX + 30, y: 250, z: s.worldZ })).toBeNull();
    }
    const met = makeStructureProbe(world, RAPIER), eye = { x: 1, y: 53, z: -2.5 };
    expect(met(eye, { x: -9, y: 53, z: -2.5 })).toBeCloseTo(2, 3); // the lodge's east wall stands at x -1
    expect(met(eye, { x: -0.9, y: 53, z: -2.5 })).toBeNull();
    expect(met(eye, eye)).toBeNull();
  });

  const TOP = 52;
  const home = () => {
    const index = createGroundIndex();
    const flat = { positions: new Float32Array([0, TOP, 0, 0, TOP, 16, 16, TOP, 0, 16, TOP, 16]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]) };
    for (let cx = -2; cx <= 1; cx++) for (let cz = -2; cz <= 1; cz++) index.setChunk(cx, cz, flat);
    index.setWalls(outpostWalls(), WALL_FOOT_Y, WALL_TOP_Y);
    return index;
  };
  /** One monster walked by the worker's own steps from (x, z) to the goal; the columns it stood in. */
  const march = (index, x, z, goal) => {
    const e = { type: 'zombie', position: { x, y: TOP + 0.5, z } }, trod = new Set();
    for (let i = 0; i < 1200 && Math.hypot(goal.x - e.position.x, goal.z - e.position.z) > 1; i++) {
      const p = e.position, { heightGrid } = mobGridsAt(p.x, p.z, p.y - 0.5, index.floorAt, index.topAt);
      const { gx, gz } = steerGoalCell(goal.x, goal.z, p.x, p.z);
      const path = findLocalPath(heightGrid, 4, 4, gx, gz);
      const to = path?.length > 1 ? { x: cellCentre(path[1][0], gridOrigin(p.x)), z: cellCentre(path[1][1], gridOrigin(p.z)) } : goal;
      const d = Math.hypot(to.x - p.x, to.z - p.z) || 1, step = Math.min(0.15, d);
      const m = clampMove(heightGrid, p.x, p.z, p.x + ((to.x - p.x) / d) * step, p.z + ((to.z - p.z) / d) * step);
      p.x = m.x; p.z = m.z;
      snapMob(e, index.floorAt, index.topAt, i);
      trod.add(`${Math.floor(p.x + 0.1)},${Math.floor(p.z + 0.1)}`);
    }
    return { left: Math.hypot(goal.x - e.position.x, goal.z - e.position.z), trod };
  };

  it('a monster from behind any building walks round it to the brazier, never through', () => {
    const index = home(), walls = new Set(outpostWalls().map(String));
    expect(walls.size, 'SETUP: no building fills a column').toBeGreaterThan(30);
    for (const b of [LODGE, ...HUB_BUILDINGS]) {
      const [x, z] = b.pos, r = Math.hypot(x, z), out = (r + 5) / r;
      const { left, trod } = march(index, x * out, z * out, HEARTH_BRAZIER);
      expect(left, `the one behind the ${b.kind ?? 'lodge'} never came`).toBeLessThanOrEqual(1);
      expect([...trod].filter((c) => walls.has(c)), `it walked through the ${b.kind ?? 'lodge'}`).toEqual([]);
    }
  });

  it('from every side, and to a player at any corner of the hamlet', () => {
    const index = home(), walls = new Set(outpostWalls().map(String));
    const goals = [HEARTH_BRAZIER, ...[LODGE, ...HUB_BUILDINGS].flatMap(({ pos: [x, z] }) => [[3.6, 0], [-3.6, 0], [0, 3.6], [0, -3.6]].map(([dx, dz]) => ({ x: x + dx, z: z + dz })))]
      .filter((g) => !walls.has(`${Math.floor(g.x + 0.1)},${Math.floor(g.z + 0.1)}`));
    const stuck = [];
    for (const goal of goals) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, { left } = march(index, Math.cos(a) * 22, Math.sin(a) * 22, goal);
      if (left > 1.5) stuck.push(`from ${(a * 57.3).toFixed(0)} deg to (${goal.x.toFixed(1)}, ${goal.z.toFixed(1)}): ${left.toFixed(1)} m short`);
    }
    expect(stuck).toEqual([]);
  });

  it('a cellar dug under a house is open, and a drop in a house lies on its floor, not on the roof built over it', () => {
    const index = home(), [x, z] = LODGE.pos;
    const box = (lo, hi) => { index.addCell(Math.floor(x), lo, Math.floor(z)); for (let y = lo + 1; y < hi; y++) index.addCell(Math.floor(x), y, Math.floor(z)); };
    box(60, 61); // a player's roof over the lodge
    expect(index.floorAt(x, z, TOP)).toBe(Infinity);
    expect(floorUnderPoint(index.floorAt, index.topAt, x, z, TOP + 0.8)).toBeCloseTo(TOP, 6);
    index.setChunk(-1, -1, null); // the ground dug away under it, down to a floor at 41
    box(40, 41);
    expect(index.floorAt(x, z, 41)).toBe(41);
  });

  it('nothing spawns in a building or against its wall, and what falls there lies on the land', () => {
    const index = home();
    for (const { pos: [x, z] } of [LODGE, HUB_BUILDINGS[2]]) {
      expect(spawnGroundAt(index.floorAt, index.topAt, x, z)).toBeNull();
      expect(index.topAt(x, z)).toBeCloseTo(TOP, 6);
    }
    expect(spawnGroundAt(index.floorAt, index.topAt, 5, -1)).toBeCloseTo(TOP, 6);
  });
});
