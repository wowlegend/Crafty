import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { modelCollider, wallCollider, inWall, inStone, bodyInStone, makeStructureProbe, LAND_ONLY } from './structureColliders.js';
import { villageColumns, WALL_FOOT_M, WALL_TOP_M } from '../render/villageGeometry.js';
import { createGroundIndex } from './groundIndex.js';
import { HUB_BUILDINGS, standsAt } from './hubLayout.js';
import { HEARTH_BRAZIER } from './homeAnchor.js';
import { heightGridAt, findLocalPath, clampMove, snapMob, cellCentre, gridOrigin } from '../game/localPath.js';
import { steerGoalCell } from '../game/mobSteering.js';
import { makeChaseWays } from '../game/chaseWays.ts';
import { blowLands, feetUnderEye } from '../combat/blowPath.ts';
import { spawnGroundAt, floorUnderPoint } from '../game/mobFloor.js';
import { castRayNearest } from './buildRay.js';
import { pointSolid } from '../game/formFit.ts';

beforeAll(() => RAPIER.init());

describe('landmarks and houses are solid to the player, and not ground', () => {
  let world;
  beforeEach(() => {
    world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, 9.5, 0)); // land, its top at 10
  });
  const down = (x, z, groups) => {
    const hit = world.castRay(new RAPIER.Ray({ x, y: 300, z }, { x: 0, y: -1, z: 0 }), 400, true, undefined, groups);
    return hit && 300 - hit.timeOfImpact;
  };
  const turnedBox = new THREE.BoxGeometry(6, 4, 1).translate(3, 2, 0);

  it('a model is solid where it is drawn, its turn included, and under it the ground is still the land', () => {
    modelCollider(world, RAPIER, turnedBox, [20, 10, -8], 0.7);
    world.step();
    const drawn = new THREE.Object3D();
    drawn.position.set(20, 10, -8);
    drawn.rotation.set(0, 0.7, 0);
    drawn.updateMatrixWorld();
    const tip = new THREE.Vector3(5.5, 0, 0).applyMatrix4(drawn.matrixWorld);
    expect(down(tip.x, tip.z)).toBeCloseTo(14, 3);
    expect(down(tip.x, tip.z, LAND_ONLY)).toBeCloseTo(10, 3);
    const ray = new RAPIER.Ray({ x: tip.x, y: 300, z: tip.z }, { x: 0, y: -1, z: 0 });
    expect(300 - castRayNearest(world, ray, 400, undefined, undefined, undefined, undefined, LAND_ONLY).timeOfImpact).toBeCloseTo(10, 3);
    // A player stood inside it is known to be, and one beside, over or before it is not: by what stands it up, and by what takes a body out of rock.
    const at = (x, y, z) => { const p = new THREE.Vector3(x, y, z).applyMatrix4(drawn.matrixWorld), is = inStone(turnedBox, [20, 10, -8], 0.7, p); expect(pointSolid(world, RAPIER, p.x, p.y, p.z)).toBe(is); return is; };
    expect(at(5.5, 1, 0.1)).toBe(true);
    expect([at(5.5, 5, 0.1), at(5.5, 1, 0.9), at(-0.5, 1, 0)]).toEqual([false, false, false]);
  });
  it('a stone closes round nobody: it waits for the whole body, and not for the eye alone', () => {
    const stone = new THREE.BoxGeometry(2, 6, 2), eye = (x) => ({ x: 20 + x, y: 12.6, z: -8 }), round = (x) => bodyInStone(stone, [20, 13, -8], 0, eye(x));
    expect([inStone(stone, [20, 13, -8], 0, eye(1.2)), round(0), round(1.2), round(1.6)]).toEqual([false, true, true, false]);
  });
  it('a wall is where its box is, and says who stands in it', () => {
    const w = { p: new THREE.Vector3(5, 11, 5), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.6), half: [3, 1, 0.2] };
    wallCollider(world, RAPIER, w);
    world.step();
    const end = new THREE.Vector3(2.5, 0, 0).applyQuaternion(w.q).add(w.p);
    expect(down(end.x, end.z)).toBeCloseTo(12, 3);
    expect(inWall(w, end)).toBe(true);
    expect(inWall(w, new THREE.Vector3(0, 0, 1.2).applyQuaternion(w.q).add(w.p))).toBe(false);
  });
});

describe('the buildings at home stand in everyone\'s way', () => {
  it('a spell is stopped by a house and by a landmark\'s stone, and by nothing else', () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    wallCollider(world, RAPIER, { p: new THREE.Vector3(-2, 53, 0), q: new THREE.Quaternion(), half: [1, 2, 2] });
    modelCollider(world, RAPIER, new THREE.BoxGeometry(2, 4, 4), [20, 53, 0], 0);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 5, 5).setTranslation(-0.5, 53, 0)); // the land's, or a mission's: not this probe's
    world.step();
    const met = makeStructureProbe(world, RAPIER), eye = { x: 1, y: 53, z: 0 };
    expect(met(eye, { x: -9, y: 53, z: 0 })).toBeCloseTo(2, 3);
    expect(met(eye, { x: 30, y: 53, z: 0.5 })).toBeCloseTo(18, 1);
    expect(met(eye, { x: -0.9, y: 53, z: 0 })).toBeNull();
    expect(met(eye, eye)).toBeNull();
    // Whether a crate has come down in a house is asked the same way, from the spot to just over it (systems/LootSystem.tsx).
    expect(met({ x: -2, y: 53, z: 0.5 }, { x: -2, y: 53.1, z: 0.5 })).toBe(0);
    expect(met({ x: -4, y: 53, z: 0.5 }, { x: -4, y: 53.1, z: 0.5 })).toBeNull();
  });

  const TOP = 52;
  const COLUMNS = villageColumns(() => TOP, TOP), walls = new Set(COLUMNS.map(String));
  const home = () => {
    const index = createGroundIndex();
    const flat = { positions: new Float32Array([0, TOP, 0, 0, TOP, 16, 16, TOP, 0, 16, TOP, 16]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]) };
    for (let cx = -2; cx <= 1; cx++) for (let cz = -2; cz <= 1; cz++) index.setChunk(cx, cz, flat);
    index.setWalls(COLUMNS, TOP + WALL_FOOT_M, TOP + WALL_TOP_M);
    return index;
  };
  /** One monster walked by the way it is given (game/chaseWays.ts) from (x, z) to whoever stands at the goal; the columns it stood in. */
  const march = (index, x, z, goal, ways = makeChaseWays()) => {
    const e = { type: 'zombie', position: { x, y: TOP + 0.5, z } }, trod = new Set();
    ways.update([{ id: 0, x: goal.x, y: TOP - feetUnderEye(0), z: goal.z }], 0, index.floorAt, index.rev());
    for (let i = 0; i < 1200 && Math.hypot(goal.x - e.position.x, goal.z - e.position.z) > 1; i++) {
      const p = e.position, heightGrid = heightGridAt(p.x, p.z, p.y - 0.5, index.floorAt);
      const near = () => { // out of the map's reach it feels its way (game/mobBrain.ts Walk.to)
        const { gx, gz } = steerGoalCell(goal.x, goal.z, p.x, p.z), path = findLocalPath(heightGrid, 4, 4, gx, gz);
        return path?.length > 1 ? { x: cellCentre(path[1][0], gridOrigin(p.x)), z: cellCentre(path[1][1], gridOrigin(p.z)) } : goal;
      };
      const to = ways.step(0, p.x, p.z, p.y - 0.5) ?? near();
      const d = Math.hypot(to.x - p.x, to.z - p.z) || 1, step = Math.min(0.15, d);
      const m = clampMove(heightGrid, p.x, p.z, p.x + ((to.x - p.x) / d) * step, p.z + ((to.z - p.z) / d) * step);
      p.x = m.x; p.z = m.z;
      snapMob(e, index.floorAt, index.topAt, i);
      trod.add(`${Math.floor(p.x + 0.1)},${Math.floor(p.z + 0.1)}`);
    }
    return { left: Math.hypot(goal.x - e.position.x, goal.z - e.position.z), trod };
  };

  it('a monster from behind any building walks round it to the brazier, never through', () => {
    const index = home();
    expect(walls.size, 'SETUP: no building fills a column').toBeGreaterThan(30);
    for (const b of HUB_BUILDINGS) {
      const { x, z } = standsAt(b), r = Math.hypot(x, z), out = (r + 5) / r;
      const { left, trod } = march(index, x * out, z * out, HEARTH_BRAZIER);
      expect(left, `the one behind the ${b.kind} never came`).toBeLessThanOrEqual(1);
      expect([...trod].filter((c) => walls.has(c)), `it walked through the ${b.kind}`).toEqual([]);
    }
  });

  it('from every side, and to a player at any corner of the hamlet', () => {
    const index = home();
    const goals = [HEARTH_BRAZIER, ...HUB_BUILDINGS.map(standsAt).flatMap(({ x, z }) => [[5.5, 0], [-5.5, 0], [0, 5.5], [0, -5.5]].map(([dx, dz]) => ({ x: x + dx, z: z + dz })))]
      .filter((g) => !walls.has(`${Math.floor(g.x + 0.1)},${Math.floor(g.z + 0.1)}`));
    const stuck = [];
    for (const goal of goals) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, { left } = march(index, Math.cos(a) * 22, Math.sin(a) * 22, goal);
      if (left > 1.5) stuck.push(`from ${(a * 57.3).toFixed(0)} deg to (${goal.x.toFixed(1)}, ${goal.z.toFixed(1)}): ${left.toFixed(1)} m short`);
    }
    expect(stuck).toEqual([]);
  });

  it('no blow goes through a wall of the village, from either side', () => {
    const index = home(), bare = createGroundIndex();
    const through = [];
    let n = 0;
    for (const [x, z] of COLUMNS) for (const [dx, dz] of [[1, 0], [0, 1]]) {
      if (walls.has(`${x + dx},${z + dz}`) || walls.has(`${x - dx},${z - dz}`)) continue; // a thin wall, open on both sides
      n++;
      const a = { x: x + 0.5 + dx * 1.1, z: z + 0.5 + dz * 1.1 }, b = { x: x + 0.5 - dx * 1.1, z: z + 0.5 - dz * 1.1 };
      if (blowLands(index.floorAt, a, TOP, b, TOP) || blowLands(index.floorAt, b, TOP, a, TOP)) through.push([x, z]);
      expect(blowLands(bare.floorAt, a, TOP, b, TOP)).toBe(true);
    }
    expect(n, 'SETUP: the village has no thin wall').toBeGreaterThan(3);
    expect(through).toEqual([]);
    const [x, z] = COLUMNS[0];
    expect(blowLands(index.floorAt, { x: x - 1, z }, TOP + 4, { x: x + 1, z }, TOP + 4), 'over the roof').toBe(true);
  });

  it('a spider, which goes up any wall, is stopped by a house too', () => {
    const index = home(), { x, z } = standsAt(HUB_BUILDINGS.find((b) => b.kind === 'house'));
    const e = { type: 'spider', position: { x: x + 9, y: TOP + 0.5, z } }, trod = new Set();
    for (let i = 0; i < 200; i++) {
      e.position.x -= 0.1;
      snapMob(e, index.floorAt, index.topAt, i);
      trod.add(`${Math.floor(e.position.x + 0.1)},${Math.floor(e.position.z + 0.1)}`);
    }
    expect(trod.size, 'SETUP: it never walked').toBeGreaterThan(2);
    expect([...trod].filter((c) => walls.has(c))).toEqual([]);
  });

  it('a house that goes up over a monster sets it down outside, where it can walk and be struck', () => {
    for (const b of HUB_BUILDINGS) for (const type of ['zombie', 'spider']) for (const footed of [true, false]) {
      const { x, z } = standsAt(b), bare = home(), e = { type, position: { x: x - 0.3, y: TOP + 0.5, z: z + 0.2 } };
      if (bare.floorAt(e.position.x, e.position.z, TOP) !== Infinity) continue; // the lodge's hall is open
      if (footed) { bare.setWalls([], 0, 0); snapMob(e, bare.floorAt, bare.topAt, 0); }
      const index = home();
      snapMob(e, index.floorAt, index.topAt, 1);
      expect(index.floorAt(e.position.x, e.position.z, TOP), `${type} in the ${b.kind}`).toBe(TOP);
      expect(Math.hypot(e.position.x - x, e.position.z - z), 'no further than beside it').toBeLessThan(6);
      const from = { ...e.position };
      e.position.x += (e.position.x > x ? 1 : -1) * 0.3;
      expect(snapMob(e, index.floorAt, index.topAt, 2), 'and goes on from there').toBe(false);
      expect(e.position.x).not.toBe(from.x);
    }
  });

  it('a cellar dug under a house is open, and a drop in a house lies on its floor, not on the roof built over it', () => {
    const index = home(), { x, z } = standsAt(HUB_BUILDINGS.find((b) => b.kind === 'house'));
    const box = (lo, hi) => { index.addCell(Math.floor(x), lo, Math.floor(z)); for (let y = lo + 1; y < hi; y++) index.addCell(Math.floor(x), y, Math.floor(z)); };
    box(60, 61); // a player's roof over the house
    expect(index.floorAt(x, z, TOP)).toBe(Infinity);
    expect(floorUnderPoint(index.floorAt, index.topAt, x, z, TOP + 0.8)).toBeCloseTo(TOP, 6);
    index.setChunk(0, 0, null); // the ground dug away under it, down to a floor at 41
    box(40, 41);
    expect(index.floorAt(x, z, 41)).toBe(41);
  });

  it('nothing spawns in a building or against its wall, and what falls there lies on the land', () => {
    const index = home();
    for (const { x, z } of HUB_BUILDINGS.filter((b) => ['house', 'cabin'].includes(b.kind)).map(standsAt)) {
      expect(spawnGroundAt(index.floorAt, index.topAt, x, z)).toBeNull();
      expect(index.topAt(x, z)).toBeCloseTo(TOP, 6);
    }
    expect(spawnGroundAt(index.floorAt, index.topAt, 5, -1)).toBeCloseTo(TOP, 6);
  });
});
