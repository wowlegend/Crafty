import { describe, it, expect, beforeAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { generateMesh } from '../../src/world/mesher.js';
import { createGroundIndex } from '../../src/world/groundIndex.js';
import { floorInColumn, columnFaces, floorUnderPoint, MOB_CLEARANCE } from '../../src/game/mobFloor.js';
import { stepXPOrb } from '../../src/game/xpOrbStepper.js';
import { snapMob, heightGridAt } from '../../src/game/localPath.js';
import { buildMobPayload, applyMobUpdate } from '../../src/game/mobStateSync.js';
import { drainKnockback } from '../../src/game/shove.ts';

// ---- the pure rule ---------------------------------------------------------------------------------------

describe('floorInColumn — the bottom of the air gap the feet are in', () => {
  it('of two floors above the feet, the LOWER (a step under a floating block reads as the step)', () => {
    // solid 53..54 floating, air 51..53, solid below 51: the mob walks onto the 51 step, not the 54 block.
    expect(floorInColumn([54, 53, 51, 0], 50)).toBe(51);
  });
  it('headroom counts from where the mob STANDS: a pit under a low overhang is a wall, not a drop', () => {
    expect(floorInColumn([54, 53, 45, 0], 52)).toBe(54);
    expect(floorInColumn([54, 53, 45, 0], 50), 'the same pit from lower down is a drop it fits into').toBe(45);
    expect(MOB_CLEARANCE).toBeGreaterThan(1);
    expect(MOB_CLEARANCE, 'a mob must fit through a 2-high doorway').toBeLessThan(2);
  });
});

describe('columnFaces — the faces of a column, from its crossings', () => {
  /** `crossings` as [height, 'in' or 'out'], the highest first. */
  const facesOf = (crossings) => columnFaces(crossings.map((c) => c[0]), crossings.map((c) => c[1] === 'in'), crossings.length, []);
  it('49 solid layers above the feet are a WALL, never "no data"', () => {
    const faces = facesOf(Array.from({ length: 98 }, (_, i) => [250 - i * 2, i % 2 ? 'out' : 'in']));
    expect(faces.length).toBe(98);
    expect(floorInColumn(faces, 50), 'a deep column read as no data (the mob walks through walls)').toBe(Infinity);
  });
  it('two solids back to back are one: no face between them, whichever crossing comes first', () => {
    // A tree standing on the ground at 50 over a cave from 16 down to 10. Read as a face, the plane at 50 opens an air gap
    // through the rock down to the cave's floor, and the cave's own ceiling is lost.
    for (const plane of [[[50, 'out'], [50, 'in']], [[50, 'in'], [50, 'out']], [[50.00002, 'out'], [50, 'in']]]) {
      const faces = facesOf([[60, 'in'], ...plane, [16, 'out'], [10, 'in'], [0, 'out']]);
      expect(faces).toEqual([60, 16, 10, 0]);
      expect(floorInColumn(faces, 30), 'the rock over the cave read as air').toBe(Infinity);
      expect(floorInColumn(faces, 10)).toBe(10);
    }
  });
  it('a trunk that stands a little way in the land ends there, and the land does not', () => {
    const [ys, enters, of] = [[60, 52.2, 51.6, 16, 10, 0], [1, 1, 0, 0, 1, 0], [2, 1, 2, 1, 1, 1]];
    const faces = columnFaces(ys, enters, 6, [], of);
    expect(faces).toEqual([60, 16, 10, 0]);
    expect(floorInColumn(faces, 35), 'the rock under the tree read as air').toBe(Infinity);
  });
});

// ---- the ground index over the real mesher's faces -----------------------------------------

const GROUND = 50;
/** One chunk at (0, 0): ground to 50 and a roof, a tree, a wall, a tall pillar, a low overhang and a step. */
function fixtureBlocks() {
  const b = new Uint8Array(16 * 16 * 256);
  const set = (x, y, z, t = 1) => { b[x + z * 16 + y * 256] = t; };
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < GROUND; y++) set(x, y, z);
  for (let x = 8; x <= 12; x++) for (let z = 8; z <= 13; z++) set(x, 54, z);           // ROOF: underside 54, top 55
  for (let y = 50; y <= 55; y++) set(3, y, 3, 5);                                       // TREE trunk
  for (let x = 1; x <= 5; x++) for (let z = 1; z <= 5; z++) { set(x, 56, z, 6); set(x, 57, z, 6); } // canopy 56..58
  for (let z = 0; z < 16; z++) for (let y = 50; y <= 52; y++) set(14, y, z);           // WALL: top 53
  for (let z = 0; z <= 3; z++) for (let y = 50; y <= 57; y++) set(15, y, z);           // PILLAR: top 58
  for (let x = 5; x <= 6; x++) for (let z = 12; z <= 14; z++) set(x, 51, z);          // LOW OVERHANG: gap [50, 51]
  set(7, 50, 5);                                                                        // STEP: top 51
  return b;
}

let world, floorAt, topAt;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const m = generateMesh(0, 0, fixtureBlocks());
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(m.positions), new Uint32Array(m.indices)), body);
  world.step();
  const index = createGroundIndex();
  index.setChunk(0, 0, m);
  floorAt = index.floorAt;
  // The CONTROL, a top-down ray: from y = 255, first hit.
  const ray = new RAPIER.Ray({ x: 0, y: 255, z: 0 }, { x: 0, y: -1, z: 0 });
  topAt = (x, z) => {
    ray.origin.x = x + 0.1; ray.origin.y = 255; ray.origin.z = z + 0.1;
    const hit = world.castRay(ray, 300, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
    return hit ? 255 - hit.timeOfImpact : null;
  };
});

describe('the ground index over the real mesher\'s chunk', () => {
  const near = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v);
  it('open ground, under the roof, under the canopy: the ground — where the top-down probe says roof and canopy', () => {
    expect(near(floorAt(7, 1, GROUND))).toBe(50);
    expect(near(topAt(10, 10)), 'control: the fixture has no roof').toBe(55);
    expect(near(floorAt(10, 10, GROUND))).toBe(50);
    expect(near(topAt(2, 2)), 'control: the fixture has no canopy').toBe(58);
    expect(near(floorAt(2, 2, GROUND))).toBe(50);
  });
  it('on the roof: the roof', () => {
    expect(near(floorAt(10, 10, 55))).toBe(55);
  });
  it('the step and the wall read as floors above (the step rule decides); the trunk and the tall pillar are walls', () => {
    expect(near(floorAt(7, 5, GROUND))).toBe(51);
    expect(near(floorAt(14, 5, GROUND))).toBe(53);
    expect(floorAt(3, 3, GROUND)).toBe(Infinity);
    expect(floorAt(15, 1, GROUND)).toBe(Infinity);
  });
  it('a 1-high gap under a low overhang is not walked into', () => {
    expect(near(floorAt(5, 13, GROUND))).toBe(52);
  });
});

// ---- the movers, through the calls AIWorkerSystem makes --------------------------------------------------

describe('snapMob — the snap AIWorkerSystem makes, on the ground index', () => {
  const at = (x, z, over = {}) => ({ type: 'zombie', position: { x, y: GROUND + 0.5, z }, ...over });
  it('a roof built over a standing mob does not lift it — the top-down control does', () => {
    const e = at(10.4, 10.4, { footX: 10.3, footZ: 10.3 });
    snapMob(e, floorAt, topAt);
    expect(e.position.y).toBeCloseTo(GROUND + 0.5, 3);
    const c = at(10.4, 10.4, { footX: 10.3, footZ: 10.3 });
    snapMob(c, null, topAt); // no floor probe: the old top-down snap
    expect(c.position.y, 'control: the old snap no longer lifts onto the roof — the scenario is empty').toBeCloseTo(55.5, 3);
  });
  it('walking under the canopy is taken; into the trunk or the pillar is refused, y untouched', () => {
    const e = at(1.4, 6.4); snapMob(e, floorAt, topAt);
    e.position.z = 4.4; expect(snapMob(e, floorAt, topAt)).toBe(false);
    expect(e.position.y).toBeCloseTo(GROUND + 0.5, 3);
    const t = at(2.4, 3.4); snapMob(t, floorAt, topAt);
    t.position.x = 3.4; expect(snapMob(t, floorAt, topAt), 'walked into the trunk').toBe(true);
    expect([t.position.x, t.position.z]).toEqual([2.4, 3.4]);
    expect(t.position.y).toBeCloseTo(GROUND + 0.5, 3);
    const p = at(13.4, 1.4); snapMob(p, floorAt, topAt);
    p.position.x = 15.4; expect(snapMob(p, floorAt, topAt)).toBe(true);
    expect(p.position.y, 'an Infinity floor was written as y').toBeCloseTo(GROUND + 0.5, 3);
  });
  it('a mob entombed in its OWN column (a build taller than the reach placed on it, or a first snap inside solid) is lifted out onto the top', () => {
    const first = at(15.4, 1.4); // no footing yet, feet inside the 8-high pillar
    expect(snapMob(first, floorAt, topAt)).toBe(false);
    expect(first.position.y, 'held embedded in the pillar').toBeCloseTo(58.5, 3);
    const own = at(15.4, 1.4, { footX: 15.3, footZ: 1.3 });
    expect(snapMob(own, floorAt, topAt)).toBe(false);
    expect(own.position.y, 'held embedded in the pillar').toBeCloseTo(58.5, 3);
  });
  it('a spider climbs the wall onto its floor, and the floorless pillar onto its top', () => {
    const s = at(13.4, 5.4, { type: 'spider' }); snapMob(s, floorAt, topAt);
    s.position.x = 14.4; snapMob(s, floorAt, topAt);
    expect(s.position.y).toBeCloseTo(53.5, 3);
    const s2 = at(13.4, 1.4, { type: 'spider' }); snapMob(s2, floorAt, topAt);
    s2.position.x = 15.4; snapMob(s2, floorAt, topAt);
    expect(s2.position.y).toBeCloseTo(58.5, 3);
  });
  it('in a cave whoever stands in its wall is set down beside it, and is not lifted onto the hill over it', () => {
    const floor = (x) => (x < 5 ? Infinity : GROUND), hill = () => GROUND + 15;
    for (const type of ['oreheart', 'spider']) {
      const e = at(4.4, 4.4, { type, footX: 4.4, footZ: 4.4 });
      snapMob(e, floor, hill, 0);
      expect(e.position.y, `${type} stands on the hill`).toBeCloseTo(GROUND + 0.5, 3);
      expect(e.position.x, `${type} was left in the rock`).toBeGreaterThanOrEqual(5);
    }
  });
  it('deep in rock with no way beside it, it comes up to the land: nobody could ever meet it there', () => {
    const e = at(4.4, 4.4, { type: 'skeleton', footX: 4.4, footZ: 4.4 }), rock = (x, z, feet) => (feet > GROUND + 14.8 ? GROUND + 15 : Infinity), hill = () => GROUND + 15;
    snapMob(e, rock, hill, 0);
    expect(e.position.y).toBeCloseTo(GROUND + 15.5, 3);
    expect(snapMob(e, rock, hill, 0), 'and stands there').toBe(false);
  });
});

const posted = [];
let onmessage;
beforeAll(async () => {
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { onmessage = fn; }, get onmessage() { return onmessage; } };
  await import('../../src/workers/ai.worker.ts');
});

function chase(start, player, getFloor, getTop, inside = () => false, ticks = 260) {
  const e = {
    id: 'z', passive: false, type: 'zombie', position: { x: start[0], y: GROUND + 0.5, z: start[1] }, isAggro: true,
    isMoving: false, targetX: start[0], targetZ: start[1], lastAttackTime: 0, windupUntil: 0, damage: 8, moveTimer: 0,
    speed: 1.2, rotation: 0, health: 60, maxHealth: 60,
  };
  const gridFloor = getFloor || ((x, z) => getTop(x, z));
  let now = 1000, closest = Infinity, highest = -Infinity, ticksInside = 0;
  snapMob(e, getFloor, getTop);
  for (let i = 0; i < ticks; i++) {
    const heightGrid = heightGridAt(e.position.x, e.position.z, e.position.y - 0.5, gridFloor);
    posted.length = 0;
    onmessage({ data: { type: 'TICK', playerPos: player, now, delta: 0.1, mobs: [buildMobPayload(e, { speed: e.speed, heightGrid })], wanderSeed: null } });
    for (const u of posted[posted.length - 1].updates) applyMobUpdate(e, u);
    snapMob(e, getFloor, getTop);
    closest = Math.min(closest, Math.hypot(e.position.x - player[0], e.position.z - player[2]));
    highest = Math.max(highest, e.position.y);
    if (inside(Math.floor(e.position.x + 0.1), Math.floor(e.position.z + 0.1))) ticksInside++;
    now += 100;
  }
  return { closest, highest, ticksInside, end: e.position };
}

describe('the real worker chases a player UNDER a roof and UNDER a tree — the top-down control cannot', () => {
  const underRoof = (cx, cz) => cx >= 8 && cx <= 12 && cz >= 8 && cz <= 13;
  const underCanopy = (cx, cz) => cx >= 1 && cx <= 5 && cz >= 1 && cz <= 5;
  it('under the roof: it walks in and reaches striking range; the top-down snap never gets under', () => {
    const player = [10.5, GROUND, 11.5];
    const r = chase([10.4, 3.4], player, floorAt, topAt, underRoof);
    expect(r.ticksInside, 'it never stood under the roof').toBeGreaterThan(20);
    expect(r.closest, `closest approach ${r.closest.toFixed(2)} m`).toBeLessThan(2);
    expect(r.highest, 'it stood on the roof').toBeCloseTo(GROUND + 0.5, 3);
    const c = chase([10.4, 3.4], player, null, topAt, underRoof);
    expect(c.ticksInside, 'control: the top-down snap got under the roof too — the scenario proves nothing').toBe(0);
  });
  it('under the canopy, beside the trunk: the same', () => {
    const player = [2.5, GROUND, 2.5];
    const r = chase([2.4, 9.4], player, floorAt, topAt, underCanopy);
    expect(r.ticksInside, 'it never stood under the canopy').toBeGreaterThan(20);
    expect(r.closest, `closest approach ${r.closest.toFixed(2)} m`).toBeLessThan(2);
    expect(r.highest).toBeCloseTo(GROUND + 0.5, 3);
    const c = chase([2.4, 9.4], player, null, topAt, underCanopy);
    expect(c.ticksInside, 'control: the top-down snap got under the canopy too').toBe(0);
  });
});

describe('a knockback shove under the canopy is not stopped by the canopy', () => {
  it('the full shove under the leaves; the trunk still stops it', () => {
    const e = { type: 'zombie', health: 10, position: { x: 1.2, y: GROUND + 0.5, z: 2.4 }, knockback: [0, 0, 30] };
    drainKnockback([e], floorAt); // 30 * 4/60 = a 2 m shove, z 2.4 -> 4.4, all under the canopy
    expect(e.position.z).toBeCloseTo(4.4, 6);
    const c = { type: 'zombie', health: 10, position: { x: 1.2, y: GROUND + 0.5, z: 6.4 }, knockback: [0, 0, -30] };
    drainKnockback([c], (x, z) => topAt(x, z));
    expect(c.position.z, 'control: the top-down walk let the shove in under the canopy').toBeGreaterThan(5.9);
    // Off the column seams (z + 0.1 never a whole number): a ray exactly on an edge is the blind spot above.
    const t = { type: 'zombie', health: 10, position: { x: 3.4, y: GROUND + 0.5, z: 1.45 }, knockback: [0, 0, 30] };
    drainKnockback([t], floorAt); // into the trunk at z 3
    expect(t.position.z, `the shove went through the trunk to z ${t.position.z.toFixed(2)}`).toBeLessThan(2.9);
  });
});

describe('the floor under a point', () => {
  it('floorUnderPoint asks no headroom: a point in a 1-high gap is in the gap', () => {
    expect(floorUnderPoint(floorAt, topAt, 5, 13, 50.5)).toBeCloseTo(50, 3); // under the low overhang
    expect(floorUnderPoint(null, topAt, 5, 13, 50.5), 'no floor probe: the column top').toBeCloseTo(52, 3);
  });
});

describe('a wisp of XP under the canopy waits over the ground, not over the leaves', () => {
  const drop = (groundYAt) => {
    const orb = { position: { x: 2.4, y: 51.2, z: 2.4 }, velocity: { x: 0, y: 0, z: 0 }, age: 0 };
    const ctx = { playerPos: { x: 40, y: 50, z: 40 }, groundYAt }; // far: no magnet
    for (let i = 0; i < 180; i++) stepXPOrb(orb, 1 / 60, ctx);
    return orb.position.y;
  };
  it('an orb buried inside the tall pillar surfaces on its top (a finite floor), it does not fall through it', () => {
    const orb = { position: { x: 15.4, y: 52, z: 1.4 }, velocity: { x: 0, y: 0, z: 0 }, age: 0 };
    const ctx = { playerPos: { x: 40, y: 50, z: 40 }, groundYAt: (x, z, y) => floorUnderPoint(floorAt, topAt, x, z, y) };
    for (let i = 0; i < 180; i++) stepXPOrb(orb, 1 / 60, ctx);
    expect(orb.position.y).toBeCloseTo(58.6, 1); // it waits 0.6 m over it
  });
  it('settles at the ground under the canopy; the column-top control snaps it onto the leaves', () => {
    expect(drop((x, z, y) => floorUnderPoint(floorAt, topAt, x, z, y))).toBeCloseTo(50.6, 1);
    expect(drop((x, z) => topAt(x, z)), 'control: the column top left it on the ground — the scenario is empty').toBeCloseTo(58.6, 1);
  });
});
