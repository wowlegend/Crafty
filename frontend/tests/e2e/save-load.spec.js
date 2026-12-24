import { test, expect } from './_fixtures.js';
import { bootDev, holdOffMonsters, startPlayActive } from './_boot.js';
// Reads the store, the body and the page, never a pixel: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// SAVE, RELOAD, CONTINUE: a returning player has what they had and stands where they stood. The page is played, the player
// stands on land more than three chunks from the origin and saves, the tab is reloaded as F5 does, the title offers
// Continue with the world's name and level, and it is clicked while the world builds. From the reload until 30 frames
// after the body stands at the save it is sampled every frame: it must reach the save's column, never be more than 1 m
// under the saved height there, still be there at the end, and the autosave after Continue must write that spot.
// The far column is the point: the page boots over the origin, so the save's chunks are not there when the world is first
// built, and a hold that lets go early drops the player through the gap.
// The reload's boot leaves its attempt at the world before the first render and the running world takes it back
// (game/worldBoot.js, systems/BootSettle.jsx): one left behind would hold the world on the next visit's title.
// Every landing waits for it (ci.yml). Worlds made, switched and deleted: tests/gates/world-switch-boot-gates.test.jsx.

/** In the page, before its scripts: a pointer lock is granted to a request made inside a trusted input event, or by the
 *  element that holds one, and refused otherwise, as a player's browser does. Headless Chromium granted the one the game
 *  asks for once the world is built, and play began with no Continue clicked. */
function lockOnGestureOnly() {
  const real = HTMLCanvasElement.prototype.requestPointerLock;
  const GESTURES = new Set(['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'touchend']);
  HTMLCanvasElement.prototype.requestPointerLock = function gated(...args) {
    const ev = window.event;
    if (document.pointerLockElement === this || (ev && ev.isTrusted && GESTURES.has(ev.type))) return real.apply(this, args);
    setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0);
    return Promise.reject(new DOMException('pointer lock refused (e2e: no lock without a gesture)', 'NotAllowedError'));
  };
}
const FRAMES_AFTER_ARRIVAL = 30; // frames, each up to 0.25 s of world time (game/frameStep.js MAX_FRAME_STEP_SEC)
const FAR = 48; // three chunks (CHUNK_SIZE 16): nothing at the origin's render distance reaches past this
const CANDIDATES = [[60.5, -44.5], [-60.5, 52.5], [56.5, 60.5], [-52.5, -60.5], [72.5, 8.5], [8.5, 72.5]];
const MARK = 4321;

/** In the page: what the loop reads, for every failure message. */
function gates() {
  const s = window.useGameStore.getState();
  const rb = s.playerRigidBodyRef?.current;
  const t = rb ? rb.translation() : null;
  return {
    body: t && [t.x, t.y, t.z].map((v) => Math.round(v * 100) / 100), resumeSpawn: s.resumeSpawn, worldReloading: s.worldReloading,
    built: s.isSpawnChunkLoaded, started: s.gameStarted, active: window.__craftyTest?.call('readIntents').active, alive: s.isAlive,
    locked: !!document.pointerLockElement,
  };
}

/** In the page: what a save must bring back. */
const kept = () => {
  const s = window.useGameStore.getState();
  return { coins: s.coins, level: s.level, sword: s.inventory.blocks['Iron Sword'] || 0, won: s.gameWon };
};

/** In the page: hold the body high over each candidate until its chunk streams in, then find land there (ground above
 *  the sea at 28, the four capsule corners within 0.5 m of it) and stand the body on it, still for 20 drawn frames.
 *  Hostiles within 60 m are swept every frame. Returns where it stands, or why it could not. */
async function standFar({ candidates, far }) {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const s = () => window.useGameStore.getState();
  s().setTimeOfDay?.(0.5);
  const sweep = () => {
    const cam = window.__threeCamera?.position;
    if (!cam) return;
    for (const m of window.__craftyTest.call('readMobs')) {
      if (!m.passive && m.health > 0 && Math.hypot(m.x - cam.x, m.z - cam.z) < 60) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
    }
  };
  const hold = (x, y, z) => {
    const rb = s().playerRigidBodyRef.current;
    rb.setTranslation({ x, y, z }, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  };
  const tried = [];
  for (const [cx, cz] of candidates) {
    if (Math.max(Math.abs(cx), Math.abs(cz)) < far) continue;
    let ground = null;
    for (let i = 0; i < 3600 && !Number.isFinite(ground); i++) {
      hold(cx, 110, cz);
      sweep();
      await frame();
      ground = s().getMobGroundLevel?.(cx, cz);
    }
    tried.push([cx, cz, ground]);
    if (!Number.isFinite(ground)) continue;
    const probe = s().getMobGroundLevel;
    for (let dx = -4; dx <= 4; dx += 1.5) {
      for (let dz = -4; dz <= 4; dz += 1.5) {
        const x = cx + dx, z = cz + dz;
        const y = probe(x, z);
        if (!Number.isFinite(y) || y <= 30) continue;
        const corners = [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([a, b]) => probe(x + a, z + b));
        if (!corners.every((c) => Number.isFinite(c) && Math.abs(c - y) < 0.5)) continue;
        let still = 0, last = null;
        for (let i = 0; i < 600 && still < 20; i++) {
          if (i < 3) hold(x, y + 1.2, z);
          sweep();
          await frame();
          const t = s().playerRigidBodyRef.current.translation();
          still = last !== null && Math.abs(t.y - last) < 0.002 ? still + 1 : 0;
          last = t.y;
        }
        const t = s().playerRigidBodyRef.current.translation();
        if (still >= 20 && Math.hypot(t.x - x, t.z - z) < 0.5) return { at: { x: t.x, y: t.y, z: t.z }, ground: y };
      }
    }
  }
  return { why: `SETUP: no land to stand on among the far candidates ${JSON.stringify(tried)}` };
}

test('a returning player continues from the title with what they had, and stands where they saved, three chunks out', async ({ page }) => {
  test.setTimeout(600000); // two boots, a far column streamed in twice
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.addInitScript(lockOnGestureOnly);
  await holdOffMonsters(page); // a blow moves whoever takes it a step, and where the boot stands them is asked here

  // 1. A first visit: the title starts a world, and the player comes by a level, a sword and the win.
  await bootDev(page);
  await expect(page.getByTestId('title-start'), 'a first visit\'s title has no Start').toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('title-continue'), 'a first visit offers Continue with nothing saved').toHaveCount(0);
  await startPlayActive(page);
  await page.evaluate(() => {
    const s = window.useGameStore.getState();
    s.grantXP(6000, 'e2e');
    s.addToInventory('Iron Sword', 1);
    window.useGameStore.setState({ missions: { ...s.missions, giant: { done: true } } }); // its treasure is what wins a world (missions/story.ts)
    s.markGameWon();
  });

  // 2. Stand far out and save there, through the store's save action (the one the autosave and every switch call).
  const stood = await page.evaluate(standFar, { candidates: CANDIDATES, far: FAR });
  if (stood.why) throw new Error(stood.why);
  const saved = await page.evaluate((mark) => {
    window.useGameStore.setState({ coins: mark });
    const s = window.useGameStore.getState();
    const t = s.playerRigidBodyRef.current.translation();
    s.saveActiveWorld({ x: t.x, y: t.y, z: t.z });
    const index = JSON.parse(localStorage.getItem('crafty_world_saves') || '[]');
    return { at: { x: t.x, y: t.y, z: t.z }, id: index[0]?.id, worlds: index.length, savedAt: index[0]?.saved_at };
  }, MARK);
  const had = await page.evaluate(kept);
  console.log(`save-load: stood and saved ${JSON.stringify({ stood, saved, had })}`);
  expect(saved.id, 'SETUP: the save wrote no world').toBeTruthy();
  expect(Math.max(Math.abs(saved.at.x), Math.abs(saved.at.z)), 'SETUP: the save is not three chunks out').toBeGreaterThanOrEqual(FAR);
  expect(had.level > 1 && had.sword > 0 && had.won, `SETUP: the player holds nothing a save could lose: ${JSON.stringify(had)}`).toBe(true);

  // 3. Reload the tab, as F5 does. Every frame of the new page is sampled from its first one, and every write and removal
  // of the boot's attempt at the world is recorded.
  await page.addInitScript(() => {
    window.__bodySamples = [];
    const tick = () => {
      const s = window.useGameStore?.getState?.();
      const rb = s?.playerRigidBodyRef?.current;
      if (rb) {
        const t = rb.translation();
        window.__bodySamples.push([performance.now(), t.x, t.y, t.z, s.gameStarted ? 1 : 0]);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.__attemptLog = [];
    const proto = Storage.prototype;
    const set = proto.setItem;
    const remove = proto.removeItem;
    proto.setItem = function setItem(k, v) {
      if (k === 'crafty.bootAttempt' && this === window.sessionStorage) window.__attemptLog.push(['set', String(v)]);
      return set.call(this, k, v);
    };
    proto.removeItem = function removeItem(k) {
      if (k === 'crafty.bootAttempt' && this === window.sessionStorage) window.__attemptLog.push(['remove']);
      return remove.call(this, k);
    };
  });
  await page.reload();
  await page.waitForFunction(
    () => typeof window.useGameStore === 'function' && !!window.__craftyTest && typeof window.__craftyTest.ready === 'function' && window.__craftyTest.ready(),
    null, { timeout: 60000 },
  ).catch((e) => { throw new Error(`SETUP: the reloaded page never came up (store + test bridge) — ${e.message}`); });

  // 4. The title continues the saved world.
  const cont = page.getByTestId('title-continue');
  await expect(cont, `the title offers no Continue after the reload: ${JSON.stringify(await page.evaluate(gates))}`).toBeVisible({ timeout: 30000 });
  const meta = await page.getByTestId('title-continue-meta').textContent();
  expect(meta, 'the Continue caption does not name the world, which nobody named').toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ · /);
  expect(meta, 'the Continue caption does not say its level').toContain(`Level ${had.level}`);
  await expect(page.getByTestId('title-new-world'), 'no New World beside Continue').toBeVisible();
  expect(await page.evaluate(kept), 'the reload brought back another player than the one saved').toEqual({ ...had, coins: MARK });

  // 5. Continue, as a player does once it shows, whether or not the world behind the title has finished building.
  await cont.click();
  expect(await page.evaluate(() => window.useGameStore.getState().gameStarted), 'Continue did not start play').toBe(true);
  console.log(`save-load: after the click ${JSON.stringify(await page.evaluate(gates))}`);
  const browser = page.context().browser(); // TRY
  await browser.startTracing(page, { categories: ['toplevel', 'toplevel.flow', 'cc', 'gpu', 'viz', 'blink', 'benchmark', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-cpu_profiler'] }); // TRY
  await new Promise((r) => setTimeout(r, 12000)); // TRY
  { // TRY
    const { traceEvents: events } = JSON.parse((await browser.stopTracing()).toString());
    console.log(`[trace] ${events.length} events`);
    const names = new Map(), procs = new Map(), threads = new Map();
    for (const e of events) { if (e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args.name); if (e.name === 'process_name') procs.set(e.pid, e.args.name); }
    for (const e of events) if (e.ph === 'X') { const k = `${e.pid}:${e.tid}`; if (!threads.has(k)) threads.set(k, []); threads.get(k).push(e); }
    for (const [k, list] of threads) {
      list.sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
      const self = new Map(), stack = []; let busy = 0;
      const add = (n, d) => self.set(n, (self.get(n) ?? 0) + d);
      for (const e of list) {
        while (stack.length && stack.at(-1).end <= e.ts) stack.pop();
        const d = e.dur ?? 0, what = `${e.name}${e.args?.src_func ? `(${e.args.src_func})` : ''}`;
        if (stack.length) add(stack.at(-1).what, -d); else busy += d;
        add(what, d); stack.push({ end: e.ts + d, what });
      }
      if (busy > 5e5) console.log(`[trace] ${procs.get(Number(k.split(':')[0]))} ${names.get(k) ?? k} ${(busy / 1e3).toFixed(0)} ms: ${[...self].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([n, d]) => `${n} ${(d / 1e3).toFixed(0)}`).join(' | ')}`);
      const long = list.filter((e) => e.dur > 4e5).slice(0, 6); // one long task, and what stands in it
      if (/CrRendererMain/.test(names.get(k) ?? '') && long.length) console.log(`[trace] long: ${long.map((e) => `${e.name} ${(e.dur / 1e3).toFixed(0)} ${JSON.stringify(e.args ?? {}).slice(0, 160)}`).join(' || ')}`);
    }
  } // TRY
  await startPlayActive(page); // a headless page may refuse the pointer: hold the input gate the way a lock would

  // 6. The boot stands the body at the save once that column's ground is in, then FRAMES_AFTER_ARRIVAL frames of play.
  const arrived = await page.waitForFunction((at) => {
    const s = window.useGameStore.getState();
    const t = s.playerRigidBodyRef?.current?.translation();
    return !!t && s.resumeSpawn === null && Math.hypot(t.x - at.x, t.z - at.z) < 1.5;
  }, saved.at, { timeout: 180000 }).then(() => true, () => false);
  expect(arrived, `the boot never stood the player at the save: ${JSON.stringify(await page.evaluate(gates))}`).toBe(true);
  const t0 = await page.evaluate(() => performance.now());
  await page.waitForFunction(({ t0, n }) => window.__bodySamples.filter((row) => row[0] >= t0).length >= n,
    { t0, n: FRAMES_AFTER_ARRIVAL }, { timeout: 180000 }).catch(() => {}); // a short count fails below, as SETUP
  // The autosave comes five seconds after a change (game/autosave.js), long after those frames on a quick page.
  await page.waitForFunction(({ id, was }) => JSON.parse(localStorage.getItem(`crafty_world_save_${id}`) || 'null')?.saved_at !== was,
    { id: saved.id, was: saved.savedAt }, { timeout: 20000 }).catch(() => {}); // none fails below, by name

  const r = await page.evaluate(({ at, t0, id }) => {
    const rows = window.__bodySamples;
    const near = (row) => Math.hypot(row[1] - at.x, row[3] - at.z) < 1.5;
    const first = rows.findIndex(near);
    const atCol = first < 0 ? [] : rows.slice(first).filter(near);
    const low = atCol.reduce((m, row) => (row[2] < m[2] ? row : m), atCol[0] || [0, 0, Infinity, 0]);
    const left = first < 0 ? [] : rows.slice(first).filter((row) => !near(row));
    const blob = JSON.parse(localStorage.getItem(`crafty_world_save_${id}`) || 'null');
    return {
      samples: rows.length, atColumn: atCol.length, afterArrival: rows.filter((row) => row[0] >= t0).length,
      minY: low[2], minAt: low[0], leftColumn: left.length, last: rows.at(-1), slot: blob?.player_data?.position ?? null, slotSavedAt: blob?.saved_at,
      worlds: JSON.parse(localStorage.getItem('crafty_world_saves') || '[]').length,
      attempt: { log: window.__attemptLog, left: sessionStorage.getItem('crafty.bootAttempt') },
    };
  }, { at: saved.at, t0, id: saved.id });
  const why = JSON.stringify({ ...r, saved: saved.at, gates: await page.evaluate(gates) });
  console.log(`save-load: after the reload ${why} ${JSON.stringify(pageErrors)}`);
  expect(r.afterArrival, `SETUP: fewer than ${FRAMES_AFTER_ARRIVAL} frames after the arrival: ${why}`).toBeGreaterThanOrEqual(FRAMES_AFTER_ARRIVAL);
  expect(r.atColumn, `the body was never sampled at the save's column: ${why}`).toBeGreaterThan(0);
  expect(r.minY, `the body dropped more than 1 m under the saved height at the save's column: ${why}`).toBeGreaterThanOrEqual(saved.at.y - 1);
  expect(Math.hypot(r.last[1] - saved.at.x, r.last[3] - saved.at.z), `the player did not stay at the save: ${why}`).toBeLessThan(1.5);
  expect(r.leftColumn, `the body left the save's column (a fall through the world comes back at the origin): ${why}`).toBe(0);
  expect(r.slotSavedAt, `no autosave ran after Continue (the slot cannot show what one writes): ${why}`).not.toBe(saved.savedAt);
  expect(r.slot && Math.hypot(r.slot.x - saved.at.x, r.slot.z - saved.at.z), `the autosave after Continue wrote another place: ${why}`).toBeLessThan(1.5);
  expect(r.slot && Math.abs(r.slot.y - saved.at.y), `the autosave after Continue wrote another height: ${why}`).toBeLessThan(1);
  expect(r.worlds, `the visit minted another slot: ${why}`).toBe(saved.worlds);
  expect(r.attempt.log[0], `the reload's boot left no attempt at the world before it mounted: ${why}`)
    .toEqual(['set', JSON.stringify({ world: saved.id })]);
  expect(r.attempt.left, `the world ran and its boot's attempt was not taken back, so the next visit would hold it: ${why}`).toBeNull();
  // A refused pointer lock is the headless browser's answer to the click, not the game's throw.
  expect(pageErrors.filter((e) => !/pointer ?lock/i.test(e)), 'the page threw').toEqual([]);
});
