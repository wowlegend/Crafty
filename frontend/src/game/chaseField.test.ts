import { describe, it, expect, beforeAll } from 'vitest';
import { makeChaseField } from './chaseField.ts';
import type { ChaseField } from './chaseField.ts';
import { floorInColumn } from './mobFloor.ts';
import type { FloorAt, TopAt } from './mobFloor.ts';
import { snapMob } from './localPath.ts';
import { shoveAgainstWalls } from './captureRest.ts';
import type { Mob } from '../ecs/entity.ts';
import { createGroundIndex } from '../world/groundIndex.js';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../../tests/_support/terrainWorker.js';

/**
 * A monster after a player finds its way however far round it is, walks only where a monster can, and comes to the wall
 * of a player nobody can reach.
 *
 * The walks are the game's own: the step is asked of the field, taken against the walls (captureRest.ts), and snapped to
 * the ground (localPath.ts), so a way the field gives and the mover refuses shows as a monster that never arrives.
 */

type Run = readonly number[];
type At = readonly [x: number, z: number];
type Stand = readonly [x: number, y: number, z: number];
interface World { floorAt: FloorAt; topAt: TopAt }

/** A world of columns: `spans(x, z)` is a column's solid runs from the ground up, [bottom, top] each. */
function columns(spans: (x: number, z: number) => readonly Run[]): World {
  const facesAt = (x: number, z: number) => spans(Math.floor(x + 0.1), Math.floor(z + 0.1)).slice().reverse().flatMap(([bottom, top]) => [top, bottom]);
  return {
    floorAt: (x, z, feet, clearance, reach) => floorInColumn(facesAt(x, z), feet, clearance, reach),
    topAt: (x, z) => facesAt(x, z)[0] ?? null,
  };
}
const GROUND = [0, 10];
/** Flat ground at y 10 with `cells(x, z)` built on it: the tops of what stands there, or a list of runs. */
const built = (cells: (x: number, z: number) => number | readonly Run[]) => columns((x, z) => {
  const c = cells(x, z);
  return typeof c !== 'number' ? c : c ? [[0, c]] : [GROUND];
});

interface Walk { seconds?: number; feet?: number }
/** Walks a monster from (x, z) down the field at 3 m/s for `seconds`; where it is then, and when it came to the player. */
function chase(world: World, field: ChaseField, player: Stand, [x, z]: At, { seconds = 40, feet = world.topAt(x, z)! }: Walk = {}) {
  const e = { type: 'zombie', position: { x, y: feet + 0.5, z } } as Mob;
  const p = e.position;
  let arrived: number | null = null, highest = feet;
  for (let t = 0; t < seconds && arrived === null; t += 1 / 15) {
    const s = field.step(p.x, p.z, p.y - 0.5);
    if (!s) break;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    const m = d > 0 ? Math.min(d, 0.2) / d : 0;
    shoveAgainstWalls(p, p.x + (s.x - p.x) * m, p.z + (s.z - p.z) * m, world.floorAt);
    snapMob(e, world.floorAt, world.topAt, 1);
    highest = Math.max(highest, p.y - 0.5);
    if (Math.hypot(player[0] - p.x, player[2] - p.z) < 1.6 && Math.abs(p.y - 0.5 - player[1]) < 1.6) arrived = t;
  }
  return { arrived, x: p.x, z: p.z, feet: p.y - 0.5, highest };
}
/** The field of a player standing at `player` in `world`, and a chase of them. */
function hunt(world: World, player: Stand, options?: { size?: number }) {
  const field = makeChaseField(options);
  field.update(...player, world.floorAt);
  return { field, chase: (from: At, o?: Walk) => chase(world, field, player, from, o) };
}

describe('a way round', () => {
  it('crosses open ground in a straight line, and says how far it is', () => {
    const { field } = hunt(built(() => 0), [0.5, 10, 0.5]);
    const s = { ...field.step(-9.5, 3.5, 10) };
    expect(s).toEqual({ x: 0.4, z: 0.4, dist: expect.closeTo(11.2, 5), open: true });
  });

  it('goes round a 12 m wall to the gap at its far end', () => {
    // A box round the player, 12 m wide, whose front wall stops one column short.
    const wall = (x: number, z: number) => (z === 0 && x >= 0 && x < 12) || (z >= 0 && z <= 7 && (x === 0 || x === 13)) || (z === 7 && x >= 0 && x <= 13);
    const world = built((x, z) => (wall(x, z) ? 13 : 0));
    const r = hunt(world, [2.5, 10, 3.5]).chase([2.5, -6.5]);
    expect(r.arrived, `it stands at ${r.x}, ${r.z}`).not.toBe(null);
    expect(r.highest, 'it went over the wall').toBeLessThan(10.1);
  });

  it('goes into a house by its door, from outside and down off its roof', () => {
    const edge = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) === 3;
    const inside = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < 3;
    const world = built((x, z) => {
      if (x === 0 && z === 3) return [GROUND, [12, 14]]; // the door, two high, under a lintel
      if (edge(x, z)) return 14;
      return inside(x, z) ? [GROUND, [13, 14]] : 0;
    });
    const house = hunt(world, [0.5, 10, 0.5]);
    for (const from of [[0.5, -9.5], [-8.5, 0.5], [1.5, 1.5]] as const) {
      const r = house.chase(from);
      expect(r.arrived, `from ${from} it stands at ${r.x}, ${r.feet}, ${r.z}`).not.toBe(null);
    }
  });

  it('comes up out of a cave under the player by its mouth', () => {
    // A tunnel under the grass from x 0 to 11, floor 3 and roof 6, then a stair up a block at a time to x 19.
    const world = columns((x, z) => {
      if (z < 0 || z > 1 || x < 0 || x > 18) return [GROUND];
      return x < 12 ? [[0, 3], [6, 10]] : [[0, 3 + (x - 11)]];
    });
    const { field, chase: go } = hunt(world, [0.5, 10, 0.5]);
    expect(field.step(0.5, 0.5, 10)).toMatchObject({ dist: 0 });
    expect(field.step(0.5, 0.5, 3)?.dist, 'the cave under the player is as near as the grass').toBeGreaterThan(25);
    const r = go([0.5, 0.5], { feet: 3 });
    expect(r.arrived, `it stands at ${r.x}, ${r.feet}, ${r.z}`).not.toBe(null);
  });

  it('climbs a stair a block high and no higher step, and drops off any ledge', () => {
    const cliff = built((x) => (x > 0 ? 10 + 2 : 0)); // two blocks up
    const stair = built((x) => (x > 1 ? 12 : x === 1 ? 11 : 0));
    expect(hunt(stair, [6.5, 12, 0.5]).field.step(-3.5, 0.5, 10)?.open).toBe(true);
    expect(hunt(cliff, [6.5, 12, 0.5]).field.step(-3.5, 0.5, 10)?.open).toBe(false);
    expect(hunt(cliff, [-5.5, 10, 0.5]).chase([5.5, 0.5]).arrived).not.toBe(null);
  });

  it('does not cut across a hollow it could not climb out of', () => {
    // The player's shelf is a step over where it stands, and two over the hollow beside it.
    const world = built((x, z) => (z > 0 ? 12 : x > 0 ? 10 : 11));
    expect(hunt(world, [3.5, 12, 2.5]).chase([0.85, -0.05]).arrived).not.toBe(null);
  });

  it('does not pass between two blocks that touch at a corner', () => {
    // A wall in stair steps: only its corners let the eye through.
    const world = built((x, z) => (x + z === 0 && Math.abs(x) < 9 ? 13 : 0));
    const { field, chase: go } = hunt(world, [3.5, 10, 3.5]);
    expect(field.step(-3.5, -3.5, 10)?.dist).toBeGreaterThan(18);
    expect(go([-3.5, -3.5]).arrived).not.toBe(null);
  });
});

describe('no way in', () => {
  const ring = (gap: boolean) => (x: number, z: number) => (Math.max(Math.abs(x), Math.abs(z)) === 3 && !(gap && x === 3 && z === 0) ? 13 : 0);
  const roofed = (x: number, z: number) => {
    const r = Math.max(Math.abs(x), Math.abs(z));
    return r === 3 ? 14 : r < 3 ? [GROUND, [13, 14]] : 0;
  };
  for (const [name, cells] of [['walled in', ring(false)], ['walled in under a roof', roofed]] as const) {
    it(`${name}: it comes to the wall nearest it and stays there`, () => {
      const world = built(cells);
      const { field, chase: go } = hunt(world, [0.5, 10, 0.5]);
      for (const [from, at] of [[[-12.5, 1.5], 'x'], [[1.5, -11.5], 'z']] as const) {
        expect(field.step(from[0], from[1], 10)?.open).toBe(false);
        const r = go(from, { seconds: 12 });
        const later = go(from, { seconds: 20 });
        expect(r[at], `${name}, from ${from}: ${r.x}, ${r.z}`).toBeGreaterThan(-4.2);
        expect(r[at]).toBeLessThan(-3);
        expect(Math.hypot(later.x - r.x, later.z - r.z), 'it wanders').toBeLessThan(0.05);
        expect(r.highest, 'it climbed').toBeLessThan(10.1);
      }
    });
  }

  it('goes in when a block of the wall is broken', () => {
    let gap = false;
    const world = built((x, z) => ring(gap)(x, z));
    const field = makeChaseField();
    const player = [0.5, 10, 0.5] as const;
    expect(field.update(...player, world.floorAt, 1)).toBe(true);
    expect(field.step(-8.5, 0.5, 10)?.open).toBe(false);
    gap = true;
    expect(field.update(...player, world.floorAt, 2)).toBe(true);
    expect(field.step(-8.5, 0.5, 10)?.open).toBe(true);
    expect(chase(world, field, player, [-8.5, 0.5]).arrived).not.toBe(null);
  });

  it('gathers under a player on a pillar', () => {
    const world = built((x, z) => (x === 0 && z === 0 ? 16 : 0));
    const r = hunt(world, [0.5, 16, 0.5]).chase([-9.5, 4.5], { seconds: 12 });
    expect(Math.hypot(r.x - 0.5, r.z - 0.5)).toBeLessThan(1.6);
    expect(r.feet).toBe(10);
  });
});

describe('when it is made again', () => {
  const world = built(() => 0);
  it('stands while the player keeps to one column of the same ground, a jump included', () => {
    const field = makeChaseField();
    expect(field.update(0.5, 10, 0.5, world.floorAt, 7)).toBe(true);
    expect(field.update(0.7, 11.2, 0.3, world.floorAt, 7)).toBe(false);
    expect(field.update(1.5, 10, 0.5, world.floorAt, 7)).toBe(true);
    expect(field.update(1.5, 10, 0.5, world.floorAt, 8)).toBe(true);
    expect(field.update(1.5, 10, 0.5, world.floorAt), 'told nothing of the ground, it looks').toBe(true);
  });

  it('gives no step outside its window or where there is no ground', () => {
    const field = makeChaseField({ size: 16 });
    const island: Pick<World, 'floorAt'> = { floorAt: (x, ...rest) => (x > 4 ? null : world.floorAt(x, ...rest)) };
    expect(field.step(0.5, 0.5)).toBe(null);
    field.update(0.5, 10, 0.5, island.floorAt);
    expect(field.step(-7.5, 0.5)).not.toBe(null);
    expect(field.step(-8.5, 0.5)).toBe(null);
    expect(field.step(5.5, 0.5)).toBe(null);
  });
});

describe('over the game\'s own ground', () => {
  const index = createGroundIndex();
  beforeAll(async () => {
    await loadTerrainWorker();
    sendToWorker('init', { ground: 'smooth' });
    const { post, received } = workerVerbIo({ onBroken: () => {} });
    for (let cx = -4; cx <= 3; cx++) for (let cz = -4; cz <= 3; cz++) post({ type: 'generate', payload: { cx, cz } });
    for (const { type, payload } of received) if (type === 'chunk_mesh') index.setChunk(payload.cx, payload.cz, payload);
  });

  it('a monster told of an open way walks it: hills, trees, ledges and caves', () => {
    const world = { floorAt: index.floorAt, topAt: index.topAt };
    let s = 4242;
    const random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const field = makeChaseField();
    let open = 0;
    const lost = [];
    for (let i = 0; i < 24; i++) {
      const px = (random() - 0.5) * 70, pz = (random() - 0.5) * 70, py = index.topAt(px, pz);
      if (py === null) continue;
      field.update(px, py, pz, index.floorAt);
      for (let k = 0; k < 20; k++) {
        const x = px + (random() - 0.5) * 40, z = pz + (random() - 0.5) * 40;
        const feet = k % 4 ? index.topAt(x, z) : index.floorAt(x, z, random() * 45);
        if (feet === null || !Number.isFinite(feet)) continue;
        const first = field.step(x, z, feet);
        if (!first?.open) continue;
        open++;
        const r = chase(world, field, [px, py, pz], [x, z], { feet, seconds: (first.dist / 3) * 1.5 + 3 });
        if (r.arrived === null) lost.push(`from ${[x, feet, z].map((v) => v.toFixed(1))} to ${[px, py, pz].map((v) => v.toFixed(1))}: at ${[r.x, r.feet, r.z].map((v) => v.toFixed(1))}`);
      }
    }
    expect(open, 'SETUP: open ways').toBeGreaterThan(200);
    // A few start on the crown of a tree or the face of a cave's cliff, where the slope under a column is steeper than a step.
    expect(lost.length / open, lost.slice(0, 5).join('; ')).toBeLessThan(0.01);
  });
});
