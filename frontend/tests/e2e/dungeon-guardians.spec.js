import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

const STAMP_MODULE_URL = '/src/world/dungeonStamp.ts';

// A COBBLESTONE ROOM IS GUARDED, ONCE (W3-A N9, encounters-siege plan Move G).
//
// src/world/dungeonStamp.test.js holds the room test to the worker's original formula and src/night/dungeonGuardians.test.js
// the watch (when, where, once, and through the budget). This drives the running game: the room the main thread finds with
// dungeonSiteNear has a floor where the worker stamped it (the terrain's own floor probe reads it), the night chunk's watch
// stands the dungeon group on that floor through the spawn door, and leaving and coming back stands no more.
//
// Mutation-Proof: OWED to CI (no browser here). The batch, each expected red:
//   G-e1 src/night/night.js            the guardians' interval removed          -> "no dungeon spawn"
//   G-e2 src/world/terrain.worker.js   dCenterY = DUNGEON_FLOOR_Y + 3           -> "no room floor at 13"
//   G-e3 src/night/dungeonGuardians.js cleared.add removed                      -> "the room was guarded twice"
//   G-e0 src/night/dungeonGuardians.js a comment edit (identity)                -> must SURVIVE
test.describe('dungeon guardians', () => {
  test.setTimeout(240000);

  test('the nearest room has its floor where the main thread says, gets the dungeon group on it, and only once', async ({ page }) => {
    await bootDev(page);
    await startPlayActive(page);
    await page.waitForFunction(() => window.useGameStore?.getState().spawnMob && window.useGameStore.getState().recentSpawns
      && window.useGameStore.getState().kindleHearth && window.useGameStore.getState().playerRigidBodyRef?.current
      && window.useGameStore.getState().getMobFloor && window.GameMethods?.damageMob,
    null, { timeout: 90000 }).catch((e) => { throw new Error(`SETUP: the night chunk, the spawner or the player body never came up — ${e.message}`); });

    const r = await page.evaluate(async (stampUrl) => {
      // The dev server's URL for the stamp's own module, held in a variable: a URL in the page, not a path knip resolves.
      const { dungeonSiteNear, isDungeonChunk, DUNGEON_FLOOR_Y } = await import(/* @vite-ignore */ stampUrl);
      const store = window.useGameStore;
      const call = (n, ...a) => window.__craftyTest.call(n, ...a);
      const frame = () => new Promise((res) => requestAnimationFrame(res));
      const rb = store.getState().playerRigidBodyRef.current;
      // Hold the body at (x, y, z) for `ms`, alive and full, so streaming, falling and the guardians' blows cannot move the
      // read; `until` ends the hold early.
      const hold = async (x, y, z, ms, until = () => false) => {
        const t0 = performance.now();
        while (performance.now() - t0 < ms) {
          rb.setTranslation({ x, y, z }, true);
          rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
          store.setState({ isAlive: true, playerHealth: store.getState().maxHealth });
          if (until()) return true;
          await frame();
        }
        return until();
      };
      let site = null;
      for (let ring = 0; ring < 30 && !site; ring++) {
        for (let cx = -ring; cx <= ring && !site; cx++) {
          for (let cz = -ring; cz <= ring && !site; cz++) {
            if (Math.max(Math.abs(cx), Math.abs(cz)) === ring && isDungeonChunk(cx, cz)) site = dungeonSiteNear(cx * 16 + 8, cz * 16 + 8);
          }
        }
      }
      if (!site) return { why: 'SETUP: no room within 30 chunks of the origin' };
      // Clear the live mobs before the load, so every guardian is told apart from the world's own. Not again at the room:
      // the ambient refill fills the cap while the room's chunk streams in (11 mobs on 7256216c), as it does while a player
      // digs down, and the room must be guarded all the same (systems/spawnMob.js ROOM_HEADROOM).
      for (const m of call('readMobs')) if (m.health > 0 && m.type !== 'villager' && !m.role) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
      const liveNow = () => call('readMobs').filter((m) => m.health > 0).length;
      // The door's log holds the last 64 game spawns, stamped on the page clock: read by time, not by count.
      const dungeonSince = (t) => store.getState().recentSpawns().filter((e) => e.source === 'dungeon' && e.t >= t);
      const tStart = performance.now();
      // High over the room while its chunk streams in: above GUARD_BELOW_Y, so nothing is due yet.
      const floorAt = () => store.getState().getMobFloor(site.x + 3, site.z, DUNGEON_FLOOR_Y + 0.5);
      const loaded = await hold(site.x + 3, 140, site.z, 60000, () => Number.isFinite(floorAt()));
      if (!loaded) {
        // What the column reads instead: its top, and the floor from feet at a few heights, and where the body is held.
        const g = store.getState();
        const top = g.getMobGroundLevel?.(site.x + 3, site.z);
        const floors = [13.5, 16, 20, 30, 45].map((y) => [y, String(g.getMobFloor(site.x + 3, site.z, y))]);
        const body = rb.translation();
        return { why: `SETUP: the room's chunk never gave a floor (${floorAt()}); the column's top ${top}, floors by feet `
          + `${JSON.stringify(floors)}, the body at ${[body.x, body.y, body.z].map((v) => v.toFixed(1))}, the room at ${site.x},${site.z}`, site };
      }
      const floor = floorAt();
      const altarTop = store.getState().getMobFloor(site.x, site.z, DUNGEON_FLOOR_Y + 1.5);
      const early = dungeonSince(tStart).length;
      const liveAtDoor = liveNow();
      // Into the room, beside the altar.
      const tIn = performance.now();
      await hold(site.x + 3, DUNGEON_FLOOR_Y + 1.2, site.z, 20000, () => dungeonSince(tIn).length > 0);
      await hold(site.x + 3, DUNGEON_FLOOR_Y + 1.2, site.z, 4000); // the rest of a queued group
      const spawned = dungeonSince(tIn);
      const mobs = call('readMobs');
      const inRoom = { live: liveNow(), gameSpawns: store.getState().recentSpawns().filter((e) => e.t >= tIn).length };
      const guardians = spawned.map((e) => ({ ...e, live: mobs.find((m) => m.id === e.id) || null }));
      // Away, high, and back.
      const tOut = performance.now();
      await hold(site.x + 120, 140, site.z, 3000);
      await hold(site.x + 3, DUNGEON_FLOOR_Y + 1.2, site.z, 4000);
      // A queued member of the first group may still stand late; a second group is the room guarded twice.
      const first = new Set(spawned.map((e) => e.group));
      const again = dungeonSince(tOut).filter((e) => !first.has(e.group)).length;
      return { site, floor, altarTop, early, liveAtDoor, inRoom, guardians, again, groups: [...new Set(spawned.map((e) => e.group))] };
    }, STAMP_MODULE_URL);
    expect(r.why, r.why).toBeUndefined();
    // The worker stamped the room where the main thread looks for it: stone floor at 13 beside the altar, the altar a step up.
    // Both are read off a Rapier ray, which lands a few millionths off the face (13.0000005 on CI).
    expect(r.floor, `no room floor at 13 where dungeonSiteNear put the room ${JSON.stringify(r.site)}`).toBeCloseTo(13, 3);
    expect(r.altarTop, 'the altar is not where the room\'s centre is').toBeCloseTo(14, 3);
    expect(r.early, 'guardians stood while the player was still on the surface').toBe(0);
    console.log(`[dungeon-guardians] ${r.liveAtDoor} mobs live at the room's door; in the room ${JSON.stringify(r.inRoom)}`);
    expect(r.guardians.length, `no dungeon spawn with the player in the room ${JSON.stringify(r.site)}: ${r.liveAtDoor} mobs `
      + `live at its door, then ${JSON.stringify(r.inRoom)} (live mobs, game spawns since the entry)`).toBeGreaterThan(0);
    expect(r.groups.length, `the room's guardians came as more than one group: ${r.groups}`).toBe(1);
    expect(r.groups[0]).toMatch(/^dungeon_(guard|warden)#/);
    for (const g of r.guardians) {
      expect(Math.hypot(g.x - r.site.x, g.z - r.site.z), `a guardian stood outside the room: ${JSON.stringify(g)}`).toBeLessThan(5);
      if (g.live) expect(g.live.y, `a guardian is not on the room's floor: ${JSON.stringify(g.live)}`).toBeGreaterThan(12.5);
      if (g.live) expect(g.live.y).toBeLessThan(15.5);
    }
    expect(r.again, 'the room was guarded twice').toBe(0);
  });
});
