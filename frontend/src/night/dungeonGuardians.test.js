import { describe, it, expect } from 'vitest';
import { guardiansDue, guardianSpots, makeDungeonGuardians, GUARD_RADIUS_M, GUARD_BELOW_Y } from './dungeonGuardians.ts';
import { dungeonSiteNear, isDungeonChunk, DUNGEON_FLOOR_Y } from '../world/dungeonStamp.js';
import { ENCOUNTERS } from './encounters.ts';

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
  const cleared = new Set();
  it('is due within 20 m of the centre and below y 26', () => {
    expect(guardiansDue({ x: SITE.x + 15, y: 20, z: SITE.z + 10 }, SITE, cleared)).toBe(true);
    expect(guardiansDue({ x: SITE.x, y: GUARD_BELOW_Y - 0.1, z: SITE.z }, SITE, cleared)).toBe(true);
  });
  it('is not due on the surface above the room, however near', () => {
    expect(guardiansDue({ x: SITE.x, y: GUARD_BELOW_Y, z: SITE.z }, SITE, cleared)).toBe(false);
    expect(guardiansDue({ x: SITE.x, y: 60, z: SITE.z }, SITE, cleared)).toBe(false);
  });
  it('is not due past 20 m, however deep', () => {
    expect(guardiansDue({ x: SITE.x + GUARD_RADIUS_M + 0.1, y: 14, z: SITE.z }, SITE, cleared)).toBe(false);
  });
  it('is due once per room', () => {
    const once = new Set([`${SITE.cx},${SITE.cz}`]);
    expect(guardiansDue({ x: SITE.x, y: 14, z: SITE.z }, SITE, once)).toBe(false);
    expect(guardiansDue({ x: SITE.x, y: 14, z: SITE.z }, null, cleared)).toBe(false);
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
// admission is recorded with what it was asked.
function fakeDoor(free) {
  const placed = [];
  let left = free;
  const spawn = (x, z, type, y, opts) => {
    if (left <= 0) return null;
    left -= 1;
    const m = { id: placed.length + 1, type, health: 1, elite: opts.tag?.elite };
    placed.push({ x, z, type, y, source: opts.source, group: opts.group });
    opts.onAdd?.(m);
    return m.id;
  };
  return { spawn, placed, grant: (n) => { left = n; } };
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

  it('guards a room once: leaving and coming back stands no more', () => {
    const door = fakeDoor(10);
    let at = inside;
    const watch = makeDungeonGuardians({ player: () => at, spawn: door.spawn, mobs: () => [], rng: seeded(3) });
    watch.tick();
    const n = door.placed.length;
    at = { x: SITE.x + 200, y: 60, z: SITE.z };
    watch.tick();
    at = inside;
    watch.tick();
    watch.tick();
    expect(door.placed.length).toBe(n);
  });

  it('guardians the door refuses are queued, not dropped and not forced', () => {
    // One free slot under the budget and the cap; the dungeon groups are three strong.
    const door = fakeDoor(1);
    let at = inside;
    const watch = makeDungeonGuardians({ player: () => at, spawn: door.spawn, mobs: () => [], rng: seeded(11) });
    expect(watch.tick()).toBe(1);
    expect(door.placed.length).toBe(1);
    const waiting = watch.waiting;
    expect(waiting).toBeGreaterThan(0);
    // A refused second places nothing and loses nothing.
    expect(watch.tick()).toBe(0);
    expect(watch.waiting).toBe(waiting);
    // Later seconds place the rest, leader first then in order, even after the player has walked off.
    at = { x: SITE.x + 200, y: 60, z: SITE.z };
    door.grant(1);
    expect(watch.tick()).toBe(1);
    door.grant(10);
    watch.tick();
    expect(watch.waiting).toBe(0);
    expect(door.placed.length).toBe(1 + waiting);
    expect(new Set(door.placed.map((p) => p.group)).size).toBe(1);
  });

  it('nothing is drawn while the player is on the surface above the room', () => {
    const door = fakeDoor(10);
    const watch = makeDungeonGuardians({ player: () => ({ x: SITE.x, y: 40, z: SITE.z }), spawn: door.spawn, mobs: () => [], rng: seeded(5) });
    for (let i = 0; i < 5; i++) watch.tick();
    expect(door.placed).toEqual([]);
  });
});
