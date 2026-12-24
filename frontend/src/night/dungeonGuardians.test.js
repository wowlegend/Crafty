import { describe, it, expect } from 'vitest';
import { guardiansDue, guardianSpots, makeDungeonGuardians, GUARD_RADIUS_M, GUARD_BELOW_Y } from './dungeonGuardians.js';
import { dungeonSiteNear, isDungeonChunk, DUNGEON_FLOOR_Y } from '../world/dungeonStamp.js';
import { ENCOUNTERS } from './encounters.js';
import { makeRoomPrize } from './roomPrize.ts';
import { dropCrate, spillCoins } from './spoils.ts';
import { spawnLootDrop } from '../systems/_npcShared.js';
import { pickRelic } from '../arms/relicPowers.ts';
import { isRelic } from '../game/relics.ts';
import { ecs } from '../ecs/world.ts';
import { useGameStore } from '../store/useGameStore.jsx';

// The first room near the origin: the watch finds rooms by the worker's own function, so the tests do too.
function firstSite() {
  for (let r = 0; r < 40; r++) {
    for (let cx = -r; cx <= r; cx++) {
      for (let cz = -r; cz <= r; cz++) {
        if (Math.max(Math.abs(cx), Math.abs(cz)) !== r || !isDungeonChunk(cx, cz)) continue;
        return dungeonSiteNear(cx * 16 + 8, cz * 16 + 8);
      }
    }
  }
  throw new Error('no room within 40 chunks');
}
const SITE = firstSite();
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('guardiansDue — when a room is guarded', () => {
  it('is due within 20 m of the centre and below y 26', () => {
    expect(guardiansDue({ x: SITE.x + 15, y: 20, z: SITE.z + 10 }, SITE)).toBe(true);
    expect(guardiansDue({ x: SITE.x, y: GUARD_BELOW_Y - 0.1, z: SITE.z }, SITE)).toBe(true);
  });
  it('is not due on the surface above the room, however near', () => {
    expect(guardiansDue({ x: SITE.x, y: GUARD_BELOW_Y, z: SITE.z }, SITE)).toBe(false);
    expect(guardiansDue({ x: SITE.x, y: 60, z: SITE.z }, SITE)).toBe(false);
  });
  it('is not due past 20 m, however deep', () => {
    expect(guardiansDue({ x: SITE.x + GUARD_RADIUS_M + 0.1, y: 14, z: SITE.z }, SITE)).toBe(false);
  });
});

describe('guardianSpots — where they stand', () => {
  it('on the floor, clear of the altar and inside the corner pillars', () => {
    const spots = guardianSpots(SITE, 8);
    expect(new Set(spots.map((s) => `${s.x},${s.z}`)).size).toBe(8);
    for (const s of spots) {
      const dx = Math.abs(s.x - SITE.x), dz = Math.abs(s.z - SITE.z);
      expect(Math.max(dx, dz), `a spot ${dx},${dz} stands on the 3x3 altar`).toBeGreaterThanOrEqual(2);
      expect(dx, `a spot ${dx},${dz} is in a pillar or the wall`).toBeLessThanOrEqual(4);
      expect(dz, `a spot ${dx},${dz} is in a pillar or the wall`).toBeLessThanOrEqual(4);
    }
  });
});

// The door the watch spawns through, with the shared budget's behaviour: `free` admissions, then refusals. Each
// admission is recorded with what it was asked, and stands in `alive` until the test takes it out.
function fakeDoor(free) {
  const placed = [];
  const alive = [];
  let left = free;
  const spawn = (x, z, type, y, opts) => {
    if (left <= 0) return null;
    left -= 1;
    const m = { id: placed.length + 1, type, health: 1, elite: opts.tag?.elite };
    placed.push({ x, z, type, y, source: opts.source, group: opts.group });
    opts.onAdd?.(m);
    alive.push(m);
    return m.id;
  };
  return { spawn, placed, alive, grant: (n) => { left = n; } };
}

describe('makeDungeonGuardians — the watch', () => {
  const inside = { x: SITE.x + 3, y: 14, z: SITE.z };

  it('stands the dungeon context\'s group on the room\'s floor, through the door as source dungeon', () => {
    const door = fakeDoor(10);
    const watch = makeDungeonGuardians({ player: () => inside, spawn: door.spawn, mobs: () => [], rng: seeded(7) });
    const stood = watch.tick();
    expect(stood).toBeGreaterThan(0);
    const rows = new Set(ENCOUNTERS.filter((r) => r.contexts.includes('dungeon')).map((r) => r.id));
    for (const p of door.placed) {
      expect(p.source).toBe('dungeon');
      expect(p.y).toBe(DUNGEON_FLOOR_Y);
      expect(rows.has(p.group.split('#')[0]), `group ${p.group} is not a dungeon row`).toBe(true);
      expect(Math.hypot(p.x - SITE.x, p.z - SITE.z)).toBeLessThan(5);
    }
  });

  /** A watch over `door`, with a player who goes in and out of the room. */
  const watched = (door, seed) => {
    const w = { at: inside, now: 0 };
    const watch = makeDungeonGuardians({ player: () => w.at, spawn: door.spawn, mobs: () => door.alive, rng: seeded(seed), now: () => w.now });
    /** A second in the room, and a walk out of it. */
    w.in = () => { w.at = inside; w.now += 1000; return watch.tick(); };
    w.out = () => { w.at = { x: SITE.x + 200, y: 60, z: SITE.z }; w.now += 20000; return watch.tick(); };
    /** One falls to a blade. */
    w.slay = (m) => { door.alive.splice(door.alive.indexOf(m), 1); m.health = 0; watch.kill(m); };
    return w;
  };

  it('guards a room once: with its guardians standing, leaving and coming back stands no more', () => {
    const door = fakeDoor(10);
    const w = watched(door, 3);
    const n = w.in();
    expect(n).toBeGreaterThan(1);
    w.out();
    expect(w.in() + w.in()).toBe(0);
  });

  it('those the world dropped behind a player who walked off are back when they return, and the slain are not', () => {
    const door = fakeDoor(20);
    const w = watched(door, 3);
    const n = w.in();
    w.slay(door.alive[0]);
    expect(w.in(), 'the slain one stood up again').toBe(0);
    expect(w.out(), 'placed with nobody there').toBe(0);
    door.alive.length = 0; // SpawnerSystem's cull: 100 m from every player
    expect(w.in()).toBe(n - 1);
    for (const m of [...door.alive]) w.slay(m);
    w.out();
    expect(w.in() + w.in(), 'a room won was guarded again').toBe(0);
  });

  it('and those the door refuses on that return are asked for again too', () => {
    const door = fakeDoor(20);
    const w = watched(door, 3);
    const n = w.in();
    w.out();
    door.alive.length = 0;
    door.grant(0);
    expect(w.in() + w.in(), 'SETUP: the door is full').toBe(0);
    door.grant(20);
    expect(w.in()).toBe(n);
  });

  it('one bound into a squad, or run by a friend\'s browser, is not stood up again beside them', () => {
    const door = fakeDoor(20);
    const w = watched(door, 3);
    const n = w.in();
    door.alive.pop();
    expect(w.in() + w.in(), 'another came for the one that left').toBe(0);
    w.out();
    door.alive.length = 0;
    expect(w.in()).toBe(n - 1);
  });

  it('guardians the door refuses are asked for again in order, not dropped and not forced', () => {
    // One free slot under the budget and the cap; the dungeon groups are three strong.
    const door = fakeDoor(1);
    const w = watched(door, 11);
    expect(w.in()).toBe(1);
    expect(w.in(), 'forced past the door').toBe(0);
    door.grant(1);
    expect(w.in()).toBe(1);
    door.grant(10);
    expect(w.in()).toBeGreaterThan(0);
    expect(w.in()).toBe(0);
    expect(new Set(door.placed.map((p) => p.group)).size).toBe(1);
    expect(new Set(door.placed.map((p) => `${p.x},${p.z}`)).size, 'two at one post').toBe(door.placed.length);
  });

  it('nothing is drawn while the player is on the surface above the room', () => {
    const door = fakeDoor(10);
    const watch = makeDungeonGuardians({ player: () => ({ x: SITE.x, y: 40, z: SITE.z }), spawn: door.spawn, mobs: () => [], rng: seeded(5) });
    for (let i = 0; i < 5; i++) watch.tick();
    expect(door.placed).toEqual([]);
  });

  it('the last of them gone, the altar gives up a weapon crate, a relic and coins, once in a world', () => {
    const S = useGameStore.getState, said = [];
    useGameStore.setState({ missions: {}, addNotification: (key, _type, opts) => said.push([key, opts?.vars?.way]) });
    const at = { x: SITE.x + 12, y: 14, z: SITE.z };
    const prize = makeRoomPrize({
      getState: S, setState: useGameStore.setState, player: () => at, built: () => true,
      spill: spillCoins, dropCrate, dropRelic: (item, pos) => spawnLootDrop(item, 0, pos), pickRelic,
    });
    const off = useGameStore.subscribe((s, was) => { if (s.missions !== was.missions) prize.changed(); });
    const door = fakeDoor(20), awayRun = new Set();
    let now = 0;
    const watch = () => makeDungeonGuardians({ player: () => at, spawn: door.spawn, mobs: () => door.alive, rng: seeded(3), now: () => now, runs: (id) => awayRun.has(id), won: prize.won, win: prize.win });
    const rooms = watch();
    const second = (w = rooms) => { now += 1000; prize.listen(); return w.tick(); };
    second(); second();
    expect(said, 'a digger east of it').toEqual([['notice.roomNear', 'W']]);
    const last = door.alive.pop();
    for (const m of door.alive.splice(0)) { m.health = 0; rooms.kill(m); }
    awayRun.add(last.id); // a friend's browser runs the last one now: it stands still
    second(); second();
    const lying = () => [...ecs.entities].filter((e) => e.isLootDrop || e.coin);
    expect(lying(), 'paid with one still standing').toEqual([]);
    awayRun.clear();
    second();
    const got = lying();
    expect(got.filter((e) => e.crate)).toHaveLength(1);
    expect(got.filter((e) => isRelic(e.item))).toHaveLength(1);
    expect(got.filter((e) => e.coin).reduce((n, e) => n + e.amount, 0)).toBeGreaterThanOrEqual(60);
    // The world is saved, and loaded another day.
    useGameStore.setState({ missions: structuredClone(S().missions) });
    expect(second(watch()), 'a room won was guarded again').toBe(0);
    expect(lying(), 'a room won paid again').toHaveLength(got.length);
    off();
  });
});
