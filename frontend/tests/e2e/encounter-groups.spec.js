import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { HEARTH_BRAZIER } from '../../src/world/homeAnchor.js';

// THE WORLD'S MOBS ARRIVE IN GROUPS (W3-A N3, encounters-siege plan Moves A and B). Once the night's chunk is in, the
// spawner hands its anchors to the group placer (night/groupPlacement.js), which draws from the encounter table
// (night/encounters.js) and stands each group through the spawn door, whose log (store.recentSpawns) names the group.
// The spec keeps the refill running by retiring every wild mob each second, then reads the log.
// - Groups: a group of two or more stands under one name.
// - Presence: a hostile group stands within 30 s.
// - Kid safety: no moss brute from the refill or the boot ring within 60 m of the Hearth (tier 0 has no brute row).
// A spawner that stops calling the table logs every mob without a group, and the first two go red.
// WHAT THIS DOES NOT CHECK: tier scaling and elites (tier 2 is 512 m out; src/night/groupPlacement.test.js covers them),
// the ward (src/systems/spawnMob.test.js), and how groups look and move (an eye-level session, owed).

const HEARTH = HEARTH_BRAZIER;

test('the refill and the boot ring stand groups from the encounter table', async ({ page }, testInfo) => {
  await bootDev(page);
  await startPlayActive(page, { testInfo });
  await page.waitForFunction(() => !!window.useGameStore.getState().ambientGroups, null, { timeout: 30_000 })
    .catch(() => { throw new Error('SETUP: the night chunk never published its group placer'); });

  const read = () => page.evaluate(() => {
    const s = window.useGameStore.getState();
    for (const m of window.__craftyTest.call('readMobs')) {
      if (m.health > 0 && m.role == null) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
    }
    return s.recentSpawns?.() ?? [];
  });
  const groupsOf = (log) => {
    const by = new Map();
    for (const e of log) {
      if (!e.group || e.group === 'creature') continue;
      if (!by.has(e.group)) by.set(e.group, []);
      by.get(e.group).push(e);
    }
    return [...by.values()];
  };

  const seen = [];
  const ids = new Set();
  let hostileAt = null;
  const start = Date.now();
  while (Date.now() - start < 30_000) {
    for (const e of await read()) {
      if (!ids.has(e.id)) { ids.add(e.id); seen.push(e); }
    }
    const groups = groupsOf(seen);
    if (hostileAt === null && groups.some((g) => g.some((e) => !['pig', 'cow', 'villager'].includes(e.type)))) hostileAt = Date.now() - start;
    if (hostileAt !== null && groups.some((g) => g.length >= 2)) break;
    await page.waitForTimeout(1000);
  }

  const summary = JSON.stringify(seen.slice(-12).map((e) => [e.source, e.group, e.type]));
  expect(seen.length, `SETUP: the spawn log holds nothing in 30 s`).toBeGreaterThan(0);
  expect(groupsOf(seen).some((g) => g.length >= 2), `no group of two or more stood in 30 s: ${summary}`).toBe(true);
  expect(hostileAt, `no hostile group stood within 30 s: ${summary}`).not.toBeNull();
  const brutes = seen.filter((e) => e.type === 'moss_brute' && Math.hypot(e.x - HEARTH.x, e.z - HEARTH.z) < 60);
  expect(brutes, 'a moss brute spawned within 60 m of the Hearth').toEqual([]);
});
