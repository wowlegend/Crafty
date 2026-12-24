import { describe, it, expect } from 'vitest';
import { makeChaseWays, REFRESH_MS } from './chaseWays.ts';

const EYE = 1.62;
const at = (id: number, x: number, z: number, y = 10 + EYE) => ({ id, x, y, z });

/** Flat ground at y 10 with a wall 3 m over it where `wall` says, and how often it was asked. */
function land(wall: (x: number, z: number) => boolean = () => false) {
  const world = { asked: 0, floorAt: (x: number, z: number, feet: number) => {
    world.asked++;
    const top = wall(Math.floor(x + 0.1), Math.floor(z + 0.1)) ? 13 : 10;
    return top <= feet + 4.5 ? top : Infinity;
  } };
  return world;
}
/** Whether `call` made a field: a flood asks for hundreds of columns, a look for one. */
const floods = (world: { asked: number }, call: () => void) => { const was = world.asked; call(); return world.asked - was > 50; };

describe('the ways to each player', () => {
  it('leads a monster to the player it goes for, and to nobody it was not told of', () => {
    const ways = makeChaseWays(), world = land(), players = [at(0, 0.5, 0.5), at(3, 10.5, 0.5)];
    ways.update(players, 1000, world.floorAt, 1);
    ways.update(players, 1066, world.floorAt, 1);
    expect(ways.step(0, 5.5, 0.5, 10)).toMatchObject({ dist: 5, open: true });
    expect(ways.step(0, 5.5, 0.5, 10)?.x).toBeLessThan(5);
    expect(ways.step(3, 5.5, 0.5, 10)?.x).toBeGreaterThan(6);
    expect(ways.step(1, 5.5, 0.5, 10)).toBe(null);
    expect(ways.step(0, 500, 0.5, 10), 'outside the window').toBe(null);
  });

  it('makes one field a call, each player\'s in turn and at most five times a second, however they run', () => {
    const ways = makeChaseWays(), world = land();
    let made = 0, most = 0;
    for (let t = 0; t < 3000; t += 1000 / 60) {
      const run = t * 0.006;
      const was = world.asked;
      ways.update([at(0, run, 0.5), at(1, 0.5, run), at(2, -run, 0.5)], t, world.floorAt, t);
      const asked = world.asked - was;
      if (asked > 50) made++;
      most = Math.max(most, asked);
    }
    expect(made).toBeLessThanOrEqual(3 * 15);
    expect(made).toBeGreaterThan(3 * 11);
    const one = land();
    makeChaseWays().update([at(0, 0.5, 0.5)], 0, one.floorAt, 1);
    expect(most, 'two floods in one call').toBeLessThan(one.asked * 1.5);
    for (const [id, x, z] of [[0, 17.9, 0.5], [1, 0.5, 17.9], [2, -17.9, 0.5]]) expect(ways.step(id, x, z, 10)?.dist, `player ${id}'s field is old`).toBeLessThan(3);
  });

  it('stands while nobody moves and the ground is the same, and sees a wall go up at the next turn', () => {
    let up = false;
    const ways = makeChaseWays(), world = land((x, z) => up && Math.max(Math.abs(x), Math.abs(z)) === 3);
    const alone = [at(0, 0.5, 0.5)];
    expect(floods(world, () => ways.update(alone, 0, world.floorAt, 1))).toBe(true);
    expect(floods(world, () => ways.update(alone, 5000, world.floorAt, 1))).toBe(false);
    up = true;
    expect(floods(world, () => ways.update(alone, 5016, world.floorAt, 2)), 'the ground changed after a long rest').toBe(true);
    expect(ways.step(0, 8.5, 0.5, 10)?.open).toBe(false);
    up = false;
    expect(floods(world, () => ways.update(alone, 5016 + REFRESH_MS / 2, world.floorAt, 3)), 'too soon').toBe(false);
    expect(floods(world, () => ways.update(alone, 5016 + REFRESH_MS, world.floorAt, 3))).toBe(true);
    expect(ways.step(0, 8.5, 0.5, 10)?.open).toBe(true);
  });

  it('forgets a player who left, and waits for ground that is not there yet', () => {
    const ways = makeChaseWays(), world = land(), both = [at(0, 0.5, 0.5), at(1, 4.5, 0.5)];
    ways.update(both, 0, null, undefined);
    expect(ways.step(0, 2.5, 0.5, 10)).toBe(null);
    ways.update(both, 16, world.floorAt, 1);
    ways.update(both, 32, world.floorAt, 1);
    expect(ways.step(1, 2.5, 0.5, 10)).not.toBe(null);
    ways.update(both.slice(0, 1), 48, world.floorAt, 1);
    expect(ways.step(1, 2.5, 0.5, 10)).toBe(null);
    expect(ways.step(0, 2.5, 0.5, 10)).not.toBe(null);
  });

  it('goes on when the clock is set back, as a new world sets it', () => {
    const ways = makeChaseWays(), world = land();
    ways.update([at(0, 0.5, 0.5)], 90000, world.floorAt, 1);
    expect(floods(world, () => ways.update([at(0, 6.5, 0.5)], 10, world.floorAt, 1))).toBe(true);
  });

  it('has a player in the air or under a roof on the floor they are over', () => {
    const ways = makeChaseWays(), world = land();
    ways.update([at(0, 0.5, 0.5, 10 + EYE + 1.1)], 0, world.floorAt, 1);
    expect(ways.step(0, 4.5, 0.5, 10)).toMatchObject({ dist: 4, open: true });
  });

  it('makes a field in slices beside the one that stands, and the same as at once', () => {
    const wall = (x: number, z: number) => x === 3 && Math.abs(z) < 9, world = land(wall), whole = land(wall);
    const ways = makeChaseWays({ slice: 300 }), once = makeChaseWays();
    ways.update([at(0, 0.5, 0.5)], 0, world.floorAt, 1);
    for (let i = 0; i < 12; i++) ways.work();
    expect(ways.step(0, 8.5, 0.5, 10)?.dist).toBeGreaterThan(12);
    const was = ways.step(0, 8.5, 0.5, 10)!.dist;
    let most = 0, frames = 0;
    for (let asked = world.asked; frames < 30; frames++) {
      if (frames) ways.work(); else ways.update([at(0, 0.5, 6.5)], 1000, world.floorAt, 1);
      most = Math.max(most, world.asked - asked); asked = world.asked;
      if (ways.step(0, 8.5, 0.5, 10)!.dist !== was) break;
    }
    once.update([at(0, 0.5, 6.5)], 1000, whole.floorAt, 1);
    expect(frames).toBeGreaterThan(3);
    expect(most).toBeLessThan(whole.asked / 3);
    for (const [x, z] of [[8.5, 0.5], [-7.5, 3.5], [12.5, 12.5]]) expect({ ...ways.step(0, x, z, 10) }).toEqual({ ...once.step(0, x, z, 10) });
  });
});
