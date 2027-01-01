import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { hazards, spawnHazard, castHazard, clearHazards, stepHazards, passUnseen, hazardKey, lobAt, MARK_CAP, LOB_CAP, FIRE_CAP } from './mobHazards.ts';
import type { HazardSink, HazardSpec, HazardWorld } from './mobHazards.ts';
import type { Mob } from '../ecs/entity.ts';
import { net } from '../net/role.ts';

// Flat ground at y 40, a player on it, and one monster (id 7) standing by.
const mob = { id: 7, health: 100 } as Mob;
const world: HazardWorld = { feet: { x: 0, y: 40, z: 0 }, now: 1000, mob: (id) => (id === 7 ? mob : null), floorAt: () => 40, blocked: null };
let hurts: [kind: string, damage: number, key: string][] = [], told: string[] = [];
const sink: HazardSink = {
  hurt: (h) => hurts.push([h.kind, h.damage, hazardKey(h)]),
  struck: () => told.push('struck'), landed: (h, short) => told.push(short ? 'stopped' : 'landed'),
  ended: (h, off) => told.push(off ? 'called off' : 'ended'),
};
/** Play `ms` of world time in frames of `dt`; `each` runs before every frame. */
const play = (ms: number, dt = 16, each: ((t: number) => void) | null = null) => { for (let t = 0; t < ms; t += dt) { each?.(t); stepHazards(Math.min(dt, ms - t), world, sink); world.now += dt; } };

beforeEach(() => {
  clearHazards();
  hurts = []; told = [];
  world.feet = { x: 0, y: 40, z: 0 };
  world.floorAt = () => 40;
  world.blocked = null;
  for (const k of ['staggerUntil', 'dyingUntil', 'spellSlowUntil', 'spellSlowMult', 'gripped'] as const) delete mob[k];
  mob.health = 100;
});
afterEach(() => { net.hazard = null; });

const slam = (more: Partial<HazardSpec> = {}) => spawnHazard({ kind: 'slam', x: 1, y: 40.5, z: 0, r: 3, warnMs: 900, damage: 22, owner: 7, ...more });

describe('a slam', () => {
  it('strikes whoever stands in its ring when it has filled, once', () => {
    slam();
    play(880);
    expect(hurts).toEqual([]);
    play(200);
    expect(hurts).toEqual([['slam', 22, 'slam:7']]);
    expect(told).toEqual(['struck']);
    expect(hazards).toHaveLength(0);
  });
  it('misses one who left the ring, and one in the air when it strikes', () => {
    slam();
    play(1000, 16, (t) => { if (t > 500) world.feet.x = 4.2; });
    expect(hurts).toEqual([]);
    world.feet.x = 0;
    slam();
    play(1000, 16, (t) => { world.feet.y = t > 800 ? 41 : 40; });
    expect(told).toEqual(['struck', 'struck']);
    expect(hurts).toEqual([]);
  });
  it('catches one who jumped too soon and is down again', () => {
    slam();
    play(1000, 16, (t) => { world.feet.y = t > 100 && t < 700 ? 41.5 : 40; });
    expect(hurts).toHaveLength(1);
  });
  it('spares a player on a wall over it, and reaches one down the slope it lies on', () => {
    world.floorAt = (x) => (x < 0.5 ? 44 : 40);
    world.feet.y = 44;
    slam();
    play(1000);
    expect(hurts).toEqual([]);
    world.floorAt = (x) => 40 + (x - 1) * 0.8;
    world.feet = { x: -1.5, y: 38, z: 0 };
    slam();
    play(1000);
    expect(hurts).toHaveLength(1);
  });
  it.each([
    ['staggered', () => { mob.staggerUntil = world.now + 1400; }],
    ['killed', () => { mob.health = 0; }],
    ['in the player\'s grip', () => { mob.gripped = true; }],
    ['frozen', () => { mob.spellSlowUntil = 1e9; mob.spellSlowMult = 0; }],
  ])('is called off when its monster is %s before it strikes', (_, stop) => {
    slam();
    play(500);
    stop();
    play(600);
    expect(told).toEqual(['called off']);
    expect(hurts).toEqual([]);
  });
  it('goes on when its monster was never on this screen: a friend far off runs it', () => {
    slam({ owner: 99 });
    play(1000);
    expect(hurts).toHaveLength(1);
  });
  it('two monsters\' slams hurt twice, each under its own key', () => {
    slam({ owner: 98 });
    slam({ owner: 99 });
    play(1000);
    expect(new Set(hurts.map((h) => h[2])).size).toBe(2);
  });
});

describe('a lob', () => {
  const lob = (more: Partial<HazardSpec> = {}) => spawnHazard({ kind: 'lob', x: 0, y: 41, z: 0, r: 2, from: [12, 42, 0], warnMs: 1000, damage: 18, owner: 7, ttlMs: 2000, ...more });
  it('flies an arc from the hand to its mark, and lands when it says', () => {
    const h = lob()!;
    play(500);
    const at = lobAt(h, 0.5, { x: 0, y: 0, z: 0 });
    expect(at.x).toBeCloseTo(6);
    expect(at.y).toBeGreaterThan(43);
    expect(told).toEqual([]);
    play(520);
    expect(told[0]).toBe('landed');
    expect(hurts).toEqual([['lob', 18, 'lob:7']]);
  });
  it('is on its way whatever becomes of its thrower', () => {
    lob();
    play(400);
    mob.health = 0;
    play(620);
    expect(hurts).toHaveLength(1);
  });
  it('leaves a fire that burns for a share of the hit, and none when it is told not to', () => {
    lob();
    play(1010);
    expect(hazards).toMatchObject([{ kind: 'fire', x: 0, y: 40, damage: 5, ttlMs: 2000 }]);
    clearHazards();
    lob({ ttlMs: 0 });
    play(1010);
    expect(hazards).toHaveLength(0);
  });
  it('is stopped by a roof over its mark, and burns nobody under it', () => {
    world.blocked = (a, b) => (a.y - 43) * (b.y - 43) <= 0 && b.y < a.y;
    lob();
    play(1200);
    expect(told).toEqual(['stopped']);
    expect(hurts).toEqual([]);
    expect(hazards).toHaveLength(0);
  });
});

describe('a fire', () => {
  const fire = (more: Partial<HazardSpec> = {}) => spawnHazard({ kind: 'fire', x: 0, y: 40, z: 0, r: 2, ttlMs: 2600, tickMs: 500, damage: 6, owner: 7, ...more });
  it('burns the one standing in it at its own pace, however the frames fall', () => {
    for (const dt of [8, 16, 90, 250]) {
      hurts = [];
      fire();
      play(4000, dt);
      expect(hurts, `frames of ${dt} ms`).toHaveLength(5);
      expect(hazards).toHaveLength(0);
    }
  });
  it('never sends two ticks running under one key, which the store would refuse', () => {
    fire();
    play(2600);
    for (let i = 1; i < hurts.length; i++) expect(hurts[i][2]).not.toBe(hurts[i - 1][2]);
  });
  it('spares one beside it or over it', () => {
    fire();
    world.feet.x = 2.4;
    play(1100);
    world.feet = { x: 0, y: 41.2, z: 0 };
    play(1100);
    expect(hurts).toEqual([]);
  });
  it('two patches of one monster cost what one does; two monsters\' cost double', () => {
    fire();
    play(240);
    fire();
    play(2300);
    expect(hurts).toHaveLength(5);
    clearHazards();
    hurts = [];
    fire({ owner: 98 });
    play(240);
    fire({ owner: 99 });
    play(1270);
    expect(hurts).toHaveLength(5);
  });
});

describe('a line', () => {
  it('fills, hurts nobody and goes; its monster staggered, it goes at once', () => {
    const line = () => spawnHazard({ kind: 'line', x: 0, y: 40, z: 0, from: [8, 40, 0], r: 1, warnMs: 700, owner: 7 });
    line();
    play(720);
    line();
    play(100);
    mob.staggerUntil = world.now + 1400;
    play(50);
    expect(told).toEqual(['ended', 'called off']);
    expect(hurts).toEqual([]);
  });
});

describe('the list', () => {
  it('holds still while the world does: no time passes in a hitstop', () => {
    const h = slam()!;
    play(500);
    const at = h.age;
    for (let i = 0; i < 200; i++) stepHazards(0, world, sink);
    expect(h.age).toBe(at);
    expect(told).toEqual([]);
  });
  it('refuses nonsense and a mark too many, so no blow lands that had no mark', () => {
    expect(spawnHazard({ kind: 'toString' as 'slam', x: 0, y: 0, z: 0 })).toBeNull();
    expect(slam({ x: NaN })).toBeNull();
    expect(spawnHazard({ kind: 'lob', x: 0, y: 0, z: 0 })).toBeNull();
    for (let i = 0; i < LOB_CAP; i++) expect(spawnHazard({ kind: 'lob', x: 0, y: 0, z: 0, from: [1, 1, 1] })).not.toBeNull();
    expect(spawnHazard({ kind: 'lob', x: 0, y: 0, z: 0, from: [1, 1, 1] })).toBeNull();
    for (let i = LOB_CAP; i < MARK_CAP; i++) expect(slam()).not.toBeNull();
    expect(slam()).toBeNull();
  });
  it('the ninth fire puts the oldest out', () => {
    const fires = [];
    for (let i = 0; i <= FIRE_CAP; i++) { fires.push(spawnHazard({ kind: 'fire', x: i * 9, y: 40, z: 9 })); play(16); }
    play(16);
    expect(hazards).not.toContain(fires[0]);
    expect(hazards).toHaveLength(FIRE_CAP);
  });
  it('a hit that ends the world it was in ends the step too', () => {
    slam();
    slam({ x: 2 });
    stepHazards(1000, world, { ...sink, hurt: () => clearHazards() });
    expect(hazards).toHaveLength(0);
  });
  it('casting tells the friends, and tells them nothing that was refused', () => {
    const sent: string[] = [];
    net.hazard = (h) => sent.push(h.kind);
    castHazard({ kind: 'slam', x: 0, y: 40, z: 0 });
    castHazard({ kind: 'slam', x: NaN, y: 40, z: 0 });
    expect(sent).toEqual(['slam']);
  });
});

describe('with nobody at the screen', () => {
  it('marks go by and strike nobody, and there is room for the next', () => {
    for (let i = 0; i < MARK_CAP; i++) slam();
    expect(slam(), 'the ground holds no more').toBeNull();
    for (let t = 0; t < 1000; t += 50) passUnseen(50);
    expect([hazards.length, hurts, told]).toEqual([0, [], []]);
    expect(slam()).not.toBeNull();
  });
  it('what is still to come when the player is back comes in its time', () => {
    slam(); play(100); passUnseen(700);
    play(60);
    expect(hurts).toEqual([]);
    play(60);
    expect(hurts).toHaveLength(1);
  });
  it('a stone that flew over a hill meanwhile is not stopped by it', () => {
    world.blocked = (a, b) => a.x > 5 && b.x < 5 && Math.min(a.y, b.y) < 42; // a hill at x 5, lower than its arc
    for (const before of [0, 50]) {
      told = [];
      spawnHazard({ kind: 'lob', x: 0, z: 0, from: [10, 40, 0], warnMs: 1000, height: 8, ttlMs: 0, owner: 7 });
      play(before); passUnseen(900 - before); play(200);
      expect(told).toEqual(['landed']);
    }
  });
});
