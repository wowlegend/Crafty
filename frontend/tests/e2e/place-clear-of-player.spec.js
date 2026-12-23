import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { installWorldHold } from './_worldHold.js';
import { installVoidResetCount } from './_voidReset.js';
import { surfaceBlockAt } from '../../src/world/climate.js';
import { SEA_LEVEL } from '../../src/world/oceanProfile.js';
import { MAX_FRAME_STEP_SEC } from '../../src/game/frameStep.js';

// Reads the store, mobs, camera and DOM, never a pixel or a draw: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });


// A BURST OF CLICKS AT THE SHORE NEVER SHUTS THE PLAYER IN A BLOCK (Kevin, 2026-10-30: "seems to get stuck in an invisible
// box when travelling near the oceans, or caused by digging some blocks or something, i was left click / right clicking
// chaotically"). In the booted game, on a beach column near where he stood (his screenshot's -78, -4), real left and right
// clicks build a two-high pillar in front of the player, then aim a right-click at the pillar's face at eye level (the
// cell it fills is the one the camera is in) and one straight down (the feet's cell), then mine the pillar away and
// place and mine one more block behind. Before the fix the eye-level click wrote a block around the camera: the player
// could not move, and could not see the block (every face of it points away from an eye inside it). Then the player
// walks out on real W, A, S and D. Last, a block is written around the camera the way a save from before the fix brings
// one back (the worker's edit and the store's record, as a load delivers them): the centre and the lowest point are in
// the open cell under it, so the stuck-in-rock watch reads the capsule itself (game/stuckInRock.js) and stands the player
// clear of it within CLEAR_FRAMES drawn frames, and the player walks out, a metre each way but into the block within
// WALK_SEC of stepped time. (A left click from inside such a block takes it: tests/integration/place-clear-of-player-rapier.test.jsx;
// the player is no longer left inside one to make it.)
//
// THE PRESENCE BEFORE THE ABSENCE. The same four walks run on the same spot before the burst, and each must cover a metre
// there, or the spot cannot show a trap (SETUP). The burst must aim at least one right-click whose cell lies inside the
// body at its own mousedown, or it never tested the defect (SETUP). On a failure the spec prints what holds the player:
// every placed block within 3 m with whether it lies inside the capsule, the build ray's distance to a collider from the
// eye in six directions, and the input gates (rule 4e).
//
// THE CLICK'S AIM IS SET ON ITS OWN MOUSEDOWN (tests/e2e/talents.spec.js armClickAim says why): a capture listener on
// window turns the camera to the click's yaw and pitch before the game's handler casts the build ray, and records the cell
// that ray will fill; a bubble listener added after the game's own reads the verb the press was routed to and the cell
// after it. The world is held still across the burst (_worldHold.js), so the body, mobs and day stand still between
// aims, and released for the walks.
//
// THE STAND-INS' WIRING IS LIVE. Each placing click must hold a stand-in collider (world/placedCellColliders.js) right
// after the game handled it, and the count must be back to 0 within the watch's frame bound: the worker echoed the
// click's seq on its chunk's mesh, ChunkMesh's effect marked the cell, and the after-step callback retired it. The node
// gate drives the registry itself, so this is the only check that the game wires it. A stand-in that never retires keeps
// a mined cell solid and unseen. It is a liveness check, not a timing one.
//
// WHAT THIS DOES NOT CHECK: touch placement (the same place verb), the Building Tools' multi-block footprints, a player
// running into a cell whose trimesh lands late (tests/integration/place-clear-of-player-rapier.test.jsx drives both against
// real Rapier), the cut of the player's sweep at the new colliders (the Player loop's argument to moveKinematic), or the
// look of the refusal notice. It LOGS, and does not assert, the live delay that node gate stands in for: for each placing
// click, the drawn frames until a world ray meets the new cell and until the chunk's new mesh is set, and the stand-ins
// still held on each of those frames.
//
// Mutation-Proof: see the commit trailers (red-first: the burst on the unfixed placement; the node gate's mutants).

const KEVIN = { x: -78, z: -4 };
const REFUSAL = /standing there/;
// A walk ends at WALK_STOP_M or after WALK_SEC of the world's stepped time: each drawn frame steps the world by its own
// time, up to MAX_FRAME_STEP_SEC (src/game/frameStep.js). Bounded by distance because CI's software renderer draws
// frames up to that cap apart: thirty of them at 14 m/s walked 103 m out to sea on the red run, where the seabed is
// under the void-fall line, and the reset to the origin spoiled every walk after it. Bounded by stepped time, not by
// frames: thirty frames were 7.5 s of walking at CI's few frames a second and 1 s at thirty, where a walk into the
// shallows read as held. 7.5 s is the walk CI always gave it.
const WALK_SEC = 30 * MAX_FRAME_STEP_SEC;
const WALK_STOP_M = 1.5;
const WALK_MIN_M = 1;
// The stuck-in-rock watch stands a body clear once its readings have been in the rock for 0.3 s of play (a reading every
// 0.1 s, confirmed over 0.2 s: game/stuckInRock.js), out at 0.25 s at 60 Hz and 0.283 s at 120 Hz on the real Player
// (tests/gates/player-placement-gates.test.jsx, mutation-proven there). A frame's step is its time, up to 0.25 s, so 60
// drawn frames are at least half a second of play at any rate up to 120 Hz.
const CLEAR_FRAMES = 60;
const KEYS = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
const WALK_DIRS = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] }; // x, z of each key's walk, facing -z

/** In node: beach columns near Kevin's spot, nearest first and 8 m apart. Land one block above the sea with water on one
 *  side, and the beach flat for two blocks either way along the other axis (the pillar is built along it). "Water on one
 *  side" is a neighbour AT OR BELOW the sea line: the dry shore strip (surfaceY 28) or the sea; `isWater` is false on the
 *  strip, which is dry. */
function shoreColumns(want) {
  const out = [];
  const at = (x, z) => surfaceBlockAt(x, z);
  for (let r = 0; r <= 80 && out.length < want; r++) {
    for (let dx = -r; dx <= r && out.length < want; dx++) for (let dz = -r; dz <= r && out.length < want; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = KEVIN.x + dx, z = KEVIN.z + dz;
      const c = at(x, z);
      if (c.isWater || c.surfaceY !== SEA_LEVEL + 1 || out.some((o) => Math.hypot(o.x - x, o.z - z) < 8)) continue;
      const seaward = (nx, nz) => at(nx, nz).surfaceY <= SEA_LEVEL;
      const waterX = seaward(x - 1, z) || seaward(x + 1, z);
      const waterZ = seaward(x, z - 1) || seaward(x, z + 1);
      const flatAlong = (ax, az) => [-2, -1, 1, 2].every((k) => { const n = at(x + ax * k, z + az * k); return !n.isWater && n.surfaceY === c.surfaceY; });
      if (waterX && flatAlong(0, 1)) out.push({ x, z, top: c.surfaceY + 1, along: 'z' });
      else if (waterZ && flatAlong(1, 0)) out.push({ x, z, top: c.surfaceY + 1, along: 'x' });
    }
  }
  return out;
}

/** Installed before boot: every refusal notice the page adds to its DOM, in order (a toast gone before a poll still counts). */
const installNoticeLog = () => {
  window.__e2eRefusals = [];
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) {
      if (/standing there/.test(n.textContent || '')) window.__e2eRefusals.push(n.textContent);
    }
  }).observe(document, { childList: true, subtree: true });
};

/** In the page: `n` drawn frames. */
async function frames(n) {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  for (let i = 0; i < n; i++) await frame();
}

/** In the page: the world held, noon, the body and camera put over the column (x, z) at `y` and kept still. */
function standAt({ x, z, y, capMs }) {
  const s = window.useGameStore.getState();
  s.setTimeOfDay?.(0.5);
  if (!window.__e2eHoldWorld) return { why: 'SETUP: the world hold was never installed (page.addInitScript(installWorldHold))' };
  if (!window.__e2eWorldHold || window.__e2eWorldHold.done || performance.now() >= s.hitstopUntil) window.__e2eHoldWorld({ capMs });
  const rb = s.playerRigidBodyRef?.current;
  if (!rb) return { why: 'SETUP: no player body' };
  rb.setTranslation({ x, y, z }, true);
  rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  window.__threeCamera.position.set(x, y + 0.67, z);
  return {};
}

/** In the page: the ground the physics probe finds at the column and two blocks either way along `along` (null where no
 *  collider has streamed in yet). */
function probeGround({ x, z, along }) {
  const g = window.useGameStore.getState().getMobGroundLevel;
  if (!g) return null;
  const ax = along === 'x' ? 1 : 0, az = along === 'z' ? 1 : 0;
  return [-2, -1, 0, 1, 2].map((k) => {
    const y = g(x + ax * k, z + az * k);
    return Number.isFinite(y) ? Math.round(y * 100) / 100 : null;
  });
}

/** In the page: every hostile within 80 m killed (the walks measure the player, not a mob in the way). */
function sweepHostiles() {
  const cam = window.__threeCamera.position;
  let swept = 0;
  for (const m of window.__craftyTest.call('readMobs')) {
    if (!m.passive && m.health > 0 && Math.hypot(m.x - cam.x, m.z - cam.z) < 80) {
      window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
      swept += 1;
    }
  }
  return swept;
}

/** In the page: write a block at `cell`, then on every drawn frame: first until it closes round the eye (a world ray from the
 *  camera meets the cell's own face every way), giving up only once both `minWaitFrames` frames and `minWaitMs` have
 *  passed; then, counting from that frame, until the capsule no longer reaches into the cell, at most `maxFrames` frames.
 *  Resolves to { closedOn, at (the body at the closure, and whether the capsule reached into the cell), clearOn (frames
 *  after the closure, or null) }, or { closedOn: null, frames, ms, last } when the block never closed. */
function boxedThenClear({ cell, maxFrames, minWaitFrames, minWaitMs }) {
  const [x, y, z] = cell.split('_').map(Number);
  // Written here, as a load writes a save's placed blocks, so the first reading is the frame after the write: written in
  // an evaluate of its own, the block closed and the watch stood the player on its top before this one's first frame on
  // a starved runner (#132's CI on d2fcdd48, 3/3: the body already on the block's top).
  const s = window.useGameStore.getState();
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  s.terrainWorker.postMessage({ type: 'update_block', payload: { cx, cz, x: x - cx * 16, y, z: z - cz * 16, blockType: 1 } });
  s.setWorldBlocks(new Map(s.worldBlocks).set(cell, 1));
  const dirs = { up: [0, 1, 0], down: [0, -1, 0], n: [0, 0, -1], s: [0, 0, 1], w: [-1, 0, 0], e: [1, 0, 0] };
  const round = (v) => Math.round(v * 100) / 100;
  const read = () => {
    const rb = window.useGameStore.getState().playerRigidBodyRef?.current;
    const t = rb.translation(), c = rb.collider(0), hh = c.halfHeight();
    const dx = Math.max(x - t.x, 0, t.x - (x + 1)), dz = Math.max(z - t.z, 0, t.z - (z + 1));
    const dy = Math.max(y - (t.y + hh), 0, (t.y - hh) - (y + 1));
    const eye = window.__threeCamera.position;
    const eyeRays = {};
    for (const [name, d] of Object.entries(dirs)) {
      const h = window.GameMethods.castWorldRay({ x: eye.x, y: eye.y, z: eye.z }, { x: d[0], y: d[1], z: d[2] }, 4);
      eyeRays[name] = h ? round(h.toi) : null;
    }
    return { body: [round(t.x), round(t.y), round(t.z)], inBody: Math.hypot(dx, dy, dz) < c.radius(), eyeRays };
  };
  return new Promise((resolve) => {
    const start = performance.now();
    let n = 0, closedOn = null, at = null;
    const tick = () => {
      n += 1;
      const now = read();
      if (closedOn === null) {
        // Closed when every ray from the eye meets the written cell's own face, not a fixed 0.7 m: on cube ground the eye
        // rests 0.62 over a cell's floor, on smooth ground anywhere in it (0.74 at the shore column on #132's CI on
        // 81ae1d68, so the block closed and the player was stood clear with no frame read as closed, 3/3).
        const e = window.__threeCamera.position;
        const faces = { up: y + 1 - e.y, down: e.y - y, n: e.z - z, s: z + 1 - e.z, w: e.x - x, e: x + 1 - e.x };
        if (Object.entries(now.eyeRays).every(([k, d]) => d !== null && faces[k] > 0 && d <= faces[k] + 0.02)) { closedOn = n; at = now; }
        else if (n >= minWaitFrames && performance.now() - start >= minWaitMs) {
          resolve({ closedOn: null, frames: n, ms: Math.round(performance.now() - start), last: now });
          return;
        }
      } else if (!now.inBody) { resolve({ closedOn, at, clearOn: n - closedOn }); return; }
      else if (n - closedOn >= maxFrames) { resolve({ closedOn, at, clearOn: null }); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** In the page: what holds the player. Placed blocks within 3 m (and whether each lies inside the capsule), the build
 *  ray's distance to a collider from the eye in six directions, and the gates every verb and step reads. */
function readHold() {
  const s = window.useGameStore.getState();
  const rb = s.playerRigidBodyRef?.current;
  if (!rb) return { why: 'no player body' };
  const t = rb.translation();
  const col = rb.collider(0);
  const hh = col.halfHeight(), r = col.radius();
  const inBody = (x, y, z) => {
    const dx = Math.max(x - t.x, 0, t.x - (x + 1));
    const dz = Math.max(z - t.z, 0, t.z - (z + 1));
    const dy = Math.max(y - (t.y + hh), 0, (t.y - hh) - (y + 1));
    return Math.hypot(dx, dy, dz) < r;
  };
  const placed = [];
  for (const [k, id] of s.worldBlocks) {
    if (!id) continue;
    const [x, y, z] = k.split('_').map(Number);
    if (Math.abs(x + 0.5 - t.x) > 3 || Math.abs(y + 0.5 - t.y) > 3 || Math.abs(z + 0.5 - t.z) > 3) continue;
    placed.push({ cell: k, id, inBody: inBody(x, y, z) });
  }
  const eye = window.__threeCamera.position;
  const rays = {};
  for (const [name, d] of Object.entries({ up: [0, 1, 0], down: [0, -1, 0], n: [0, 0, -1], s: [0, 0, 1], w: [-1, 0, 0], e: [1, 0, 0] })) {
    const h = window.GameMethods.castWorldRay({ x: eye.x, y: eye.y, z: eye.z }, { x: d[0], y: d[1], z: d[2] }, 4);
    rays[name] = h ? Math.round(h.toi * 100) / 100 : null;
  }
  const round = (v) => Math.round(v * 100) / 100;
  return {
    body: [round(t.x), round(t.y), round(t.z)], capsule: [round(hh), round(r)], eye: [round(eye.x), round(eye.y), round(eye.z)],
    placed, inBody: placed.filter((p) => p.inBody).map((p) => p.cell), eyeRays: rays,
    gates: { active: window.__craftyTest.call('readIntents').active, alive: s.isAlive, frozen: performance.now() < s.hitstopUntil },
  };
}

/** In the page: frames after a click until it settles (at least `minFrames`, at most `maxFrames`). For a click that paid for
 *  a cell (the stack fell at the click; the store records the cell once the worker answers that it filled it,
 *  world/placeAtHit.js): the frame the store recorded it, the frame a world ray from the eye first meets that cell, the
 *  frame its chunk's mesh in the store changed, and the stand-ins held each frame. The frame counts are a log (CI's frame
 *  times are not a player's); the caller asserts only that the last count is 0. When it settles, the cell's record and the
 *  stack are read again into the click's record (`placedNow`, `stackAfter`). */
function watchClick({ minFrames, maxFrames }) {
  const rec = window.__e2eClick;
  const paid = !!(rec && rec.verb === 'place' && rec.placeCell && rec.stackAfter < rec.stackBefore);
  const placed = paid ? rec.placeCell.split('_').map(Number) : null;
  const key = placed ? `${Math.floor(placed[0] / 16)}_${Math.floor(placed[2] / 16)}` : null;
  const out = { placed: false, frames: 0, recordedAt: null, solidAt: null, meshAt: null, standIns: [] };
  const finish = () => {
    const s = window.useGameStore.getState();
    if (rec && rec.placeCell) rec.placedNow = s.worldBlocks.get(rec.placeCell) ?? null;
    if (rec) rec.stackAfter = s.inventory.blocks.grass ?? 0;
    out.placed = !!(placed && rec.placedNow);
    return out;
  };
  return new Promise((resolve) => {
    const tick = () => {
      out.frames += 1;
      if (placed) {
        if (out.recordedAt === null && window.useGameStore.getState().worldBlocks.get(rec.placeCell)) out.recordedAt = out.frames;
        const eye = window.__threeCamera.position;
        const d = { x: placed[0] + 0.5 - eye.x, y: placed[1] + 0.5 - eye.y, z: placed[2] + 0.5 - eye.z };
        const len = Math.hypot(d.x, d.y, d.z);
        const hit = window.GameMethods.castWorldRay({ x: eye.x, y: eye.y, z: eye.z }, { x: d.x / len, y: d.y / len, z: d.z / len }, len);
        if (out.solidAt === null && hit) out.solidAt = out.frames;
        if (out.meshAt === null && window.useGameStore.getState().debugChunks?.[key]?.meshData !== window.__e2eMeshAtClick) out.meshAt = out.frames;
        out.standIns.push(window.__craftyTest.call('readPlacedCells') ?? null);
      }
      const settled = !placed || (out.recordedAt !== null && out.solidAt !== null && out.meshAt !== null && out.standIns[out.standIns.length - 1] === 0);
      if ((out.frames >= minFrames && settled) || out.frames >= maxFrames) resolve(finish());
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** In the page: arm the next mousedown. A capture listener (it runs before the game's handler) turns the camera to the
 *  aim and records the cell the place verb would fill from that ray and whether it lies inside the capsule; a bubble
 *  listener, added after the game's own, records the verb the press was routed to, the cell after, and the stack. */
function armClick({ yaw, pitch }) {
  const call = (n) => window.__craftyTest.call(n);
  const cam = window.__threeCamera;
  const rec = { yaw, pitch };
  window.__e2eClick = rec;
  let before = null;
  window.addEventListener('mousedown', () => {
    before = call('readCompatMouse') ?? null;
    cam.rotation.order = 'YXZ'; cam.rotation.y = yaw; cam.rotation.x = pitch; cam.updateMatrixWorld();
    const s = window.useGameStore.getState();
    const rb = s.playerRigidBodyRef.current;
    const t = rb.translation();
    const col = rb.collider(0);
    const hh = col.halfHeight(), r = col.radius();
    const hit = window.GameMethods.castBuildRay();
    rec.stackBefore = s.inventory.blocks.grass ?? 0;
    if (hit && hit.normal) {
      // The game's own place cell (world/buildTarget.js placeTarget): on smooth ground it is the air cell along the normal,
      // where 0.01 m out from a slope's hit is still the solid cell under it.
      const { x, y, z } = hit.placeCell;
      const dx = Math.max(x - t.x, 0, t.x - (x + 1));
      const dz = Math.max(z - t.z, 0, t.z - (z + 1));
      const dy = Math.max(y - (t.y + hh), 0, (t.y - hh) - (y + 1));
      rec.placeCell = `${x}_${y}_${z}`;
      rec.placeInBody = Math.hypot(dx, dy, dz) < r;
      rec.mineCell = `${hit.targetedX}_${hit.targetedY}_${hit.targetedZ}`;
      rec.toi = Math.round(hit.toi * 100) / 100;
      window.__e2eMeshAtClick = s.debugChunks?.[`${Math.floor(x / 16)}_${Math.floor(z / 16)}`]?.meshData ?? null;
    } else rec.placeCell = null;
  }, { capture: true, once: true });
  window.addEventListener('mousedown', () => {
    const after = call('readCompatMouse');
    const s = window.useGameStore.getState();
    rec.verb = before && after && after.presses.mouse > before.presses.mouse ? (after.verbs?.mouse ?? null) : 'none: not pressed';
    rec.placedNow = rec.placeCell ? (s.worldBlocks.get(rec.placeCell) ?? null) : null;
    rec.minedNow = rec.mineCell ? (s.worldBlocks.get(rec.mineCell) ?? null) : null;
    rec.stackAfter = s.inventory.blocks.grass ?? 0;
    rec.standInsAtClick = call('readPlacedCells') ?? null; // the game's handler has run: a placed cell's stand-in exists now
  }, { once: true });
}

/** Real W, A, S or D held from `from` until the body is WALK_STOP_M away or the world has stepped WALK_SEC, the camera
 *  level and facing -z; metres covered. */
async function walk(page, code, from) {
  const t0 = Date.now();
  const resetsBefore = await page.evaluate(({ x, y, z }) => {
    const rb = window.useGameStore.getState().playerRigidBodyRef.current;
    rb.setTranslation({ x, y, z }, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const cam = window.__threeCamera;
    cam.position.set(x, y + 0.67, z);
    cam.rotation.order = 'YXZ'; cam.rotation.y = 0; cam.rotation.x = 0; cam.updateMatrixWorld();
    return window.__e2eVoidResets;
  }, from);
  await page.evaluate(frames, 3);
  const settled = Date.now();
  await page.keyboard.down(KEYS[code]);
  const held = await page.evaluate(({ x, z, stopM, maxSec, capSec }) => new Promise((resolve) => {
    const rb = window.useGameStore.getState().playerRigidBodyRef.current;
    let drawn = 0;
    let stepped = 0;
    let last = null;
    const tick = (now) => {
      if (last !== null) stepped += Math.min((now - last) / 1000, capSec);
      last = now;
      const t = rb.translation();
      drawn += 1;
      if (Math.hypot(t.x - x, t.z - z) >= stopM || stepped >= maxSec) resolve(`${drawn} frames, ${stepped.toFixed(2)} s stepped`);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { x: from.x, z: from.z, stopM: WALK_STOP_M, maxSec: WALK_SEC, capSec: MAX_FRAME_STEP_SEC });
  await page.keyboard.up(KEYS[code]);
  const lifted = Date.now();
  await page.evaluate(frames, 3);
  const { t, resets } = await page.evaluate(() => ({
    t: window.useGameStore.getState().playerRigidBodyRef.current.translation(),
    resets: window.__e2eVoidResets,
  }));
  const m = Math.round(Math.hypot(t.x - from.x, t.z - from.z) * 100) / 100;
  // Where a walk's wall time goes: the case has run past its budget on CI's software GPU in these walks.
  console.log(`[place-clear] walk ${code}: ${m} m, held ${held} · ms: set ${settled - t0}, held ${lifted - settled}, after ${Date.now() - lifted}`);
  // The void-fall reset carries the body to the spawn hold, a long way from here: read as a walk it would hide a trap.
  // Told by the reset itself (_voidReset.js), not by the distance, which a late key-up on a slow runner also stretches.
  if (!Number.isFinite(resetsBefore) || !Number.isFinite(resets)) throw new Error('SETUP: the void-reset count was never installed (page.addInitScript(installVoidResetCount))');
  if (resets > resetsBefore) throw new Error(`SETUP: ${code} ended ${m} m from the spot at ${JSON.stringify([t.x, t.y, t.z])}: the player fell into the void and was reset, not walked`);
  return m;
}

// THE CANVAS AT A QUARTER OF ITS CSS SIZE, not the suite's half (tests/e2e/_fixtures.js E2E_DPR_CAP): nothing here reads
// a pixel, the clicks and the build ray go by CSS coordinates and the camera, and SwiftShader's cost is per drawn pixel.
// Over the sea this case's frames came 3 to 15 s apart on slow WebGPU runners and its walks ran it out of its budget:
// its four baseline walks took 158 s on one, 22 s on a fast one (CI run 47891358470). At 0.25 it passed in 1.5 to 1.8
// min alone and in every whole-shard run (CI runs 47893285709, 47898737223; DECISIONS item 592).
test.use({ e2eDprCap: 0.25 });

test.describe('placing beside the player at the shore', () => {
  test.setTimeout(300000);

  test('a burst of real clicks around the player never shuts them in a block, and a block an old save holds round the camera lets them go', async ({ page }) => {
    await page.addInitScript(installWorldHold);
    await page.addInitScript(installNoticeLog);
    await page.addInitScript(installVoidResetCount);
    const bootAt = Date.now();
    await bootDev(page);
    await startPlayActive(page);
    console.log(`[place-clear] in play ${Math.round((Date.now() - bootAt) / 1000)} s after the boot began`);
    await page.waitForFunction(() => window.__craftyTest?.call('readMobs') && window.__threeCamera && window.GameMethods?.castBuildRay
      && window.GameMethods?.castWorldRay && window.GameMethods?.damageMob && window.useGameStore.getState().getMobGroundLevel, null, { timeout: 60000 })
      .catch((e) => { throw new Error(`SETUP: the build ray, ground probe and camera never came up — ${e.message}`); });
    const capMs = test.info().timeout || 300000;

    // 1. A BEACH COLUMN, AND THE PRESENCE. Stood over it under the held world until its colliders stream in, then put on
    // the ground the probe finds there (the capsule's centre 0.96 m over it, as it rests); from there the player must
    // walk a metre each way before any click, or the next column is tried (a cactus or a tree can stand in the way).
    const candidates = shoreColumns(4);
    expect(candidates.length, `SETUP: no beach column one block over the sea within 80 m of ${JSON.stringify(KEVIN)}`).toBeGreaterThan(0);
    await page.evaluate(() => window.useGameStore.setState((st) => ({ selectedBlock: 'grass', buildingMode: 'single', buildSize: 1,
      inventory: { ...st.inventory, blocks: { ...st.inventory.blocks, grass: 64 } } })));
    let spot = null;
    let baseline = null;
    const tried = [];
    for (const c of candidates) {
      const from = { x: c.x + 0.5, y: c.top + 0.96, z: c.z + 0.5 };
      const staged = await page.evaluate(standAt, { ...from, y: c.top + 1.2, capMs });
      expect(staged.why, staged.why).toBeUndefined();
      let ground = null, answers = 0;
      await expect.poll(async () => {
        ground = await page.evaluate(probeGround, { x: from.x, z: from.z, along: c.along });
        answers += 1;
        return !!ground && ground.every((g) => g !== null);
      }, { timeout: 60000 }).toBe(true)
        .catch((e) => { throw new Error(`SETUP: the colliders around the beach column ${c.x}, ${c.z} never streamed in: the page answered ${answers} probes, the last ${JSON.stringify(ground)} — ${e.message.split('\n')[0]}`); });
      // Generated ground: the column's top face on cube ground; smooth ground runs within about half a cell of it, where a
      // cactus, a tree or a placed block stands a whole cell or more over it.
      if (!ground.every((g) => Math.abs(g - c.top) < 0.75)) { tried.push({ ...c, ground }); continue; }
      from.y = ground[2] + 0.96;
      await page.evaluate(standAt, { ...from, capMs });
      await page.evaluate(() => window.__e2eWorldHold.release());
      await page.evaluate(sweepHostiles);
      const walks = {};
      for (const code of Object.keys(KEYS)) walks[code] = await walk(page, code, from);
      tried.push({ ...c, ground, walks });
      if (Object.values(walks).every((m) => m >= WALK_MIN_M)) { spot = { ...c, from }; baseline = walks; break; }
    }
    expect(spot, `SETUP: no beach column had the generated ground and a metre's walk each way before any click (tried ${JSON.stringify(tried)})`).not.toBeNull();
    console.log(`[place-clear] beach column ${spot.x}, ${spot.z} (top ${spot.top}, pillar along ${spot.along}); baseline walks ${JSON.stringify(baseline)}`);

    // 2. THE BURST. Forward is +along: a block on the ground ahead, one on top of it, a level right-click at the pillar's
    // face (the eye's cell), one straight down (the feet's cell), the pillar mined away, a block placed behind and mined.
    await page.evaluate(standAt, { ...spot.from, capMs });
    await page.evaluate(sweepHostiles);
    const ahead = spot.along === 'z' ? Math.PI : -Math.PI / 2; // three.js: yaw 0 faces -z, PI faces +z, -PI/2 faces +x
    const behind = ahead + Math.PI;
    const down = -Math.PI / 2 + 0.02;
    // The second click looks at the top of the block the first one laid, from the eye's own height: smooth ground puts the
    // two anywhere in a cell of each other.
    const eyeY = await page.evaluate(() => window.__threeCamera.position.y);
    const clicks = [];
    const onTop = () => -Math.atan2(eyeY - (Number(clicks[0].placeCell?.split('_')[1]) + 1), 0.8);
    const burst = [
      ['right', ahead, -1.0], ['right', ahead, onTop], ['right', ahead, 0], ['right', ahead, down],
      ['left', ahead, 0], ['left', ahead, onTop], ['right', behind, -1.0], ['left', behind, -1.0], ['right', behind, down],
    ];
    await page.mouse.move(640, 400);
    for (const [button, yaw, aim] of burst) {
      const pitch = typeof aim === 'function' ? aim() : aim;
      await page.evaluate(armClick, { yaw, pitch });
      await page.mouse.click(640, 400, { button });
      // At least 4 frames: the edit's re-mesh lands and a step puts its collider in the scene.
      const latency = await page.evaluate(watchClick, { minFrames: 4, maxFrames: 30 });
      clicks.push({ button, ...(await page.evaluate(() => window.__e2eClick)), latency });
    }
    const held = await page.evaluate(readHold);
    console.log(`[place-clear] clicks ${JSON.stringify(clicks)}`);
    console.log(`[place-clear] click to solid, in drawn frames: ${JSON.stringify(clicks.filter((c) => c.latency.placed).map((c) => ({ cell: c.placeCell, standInsAtClick: c.standInsAtClick, ...c.latency })))}`);
    console.log(`[place-clear] after the burst ${JSON.stringify(held)}`);
    const pressed = clicks.filter((c) => c.verb === 'place' || c.verb === 'mine');
    expect(pressed.length, `SETUP: of ${clicks.length} clicks, only ${pressed.length} reached the place or mine verb (gates ${JSON.stringify(held.gates)}; clicks ${JSON.stringify(clicks)})`).toBe(clicks.length);
    const intoBody = clicks.filter((c) => c.button === 'right' && c.placeInBody);
    expect(intoBody.length, `SETUP: no right-click aimed at a cell inside the body, so the burst never tested the defect (clicks ${JSON.stringify(clicks)})`).toBeGreaterThan(0);

    // THE STAND-INS ARE LIVE: one held from each placing click, and every one retired within the watch's frame bound.
    const placing = clicks.filter((c) => c.latency.placed);
    expect(placing.length, `SETUP: no click placed a cell, so the stand-ins were never made (clicks ${JSON.stringify(clicks)})`).toBeGreaterThan(0);
    for (const c of placing) {
      expect(c.standInsAtClick, `the placing click at ${c.placeCell} held no stand-in collider at the click (${JSON.stringify(c)})`).toBeGreaterThanOrEqual(1);
      expect(c.latency.standIns.at(-1), `the stand-ins after the placing click at ${c.placeCell} were not back to 0 within ${c.latency.frames} drawn frames (held ${JSON.stringify(c.latency.standIns)}; ray solid at ${c.latency.solidAt}, mesh set at ${c.latency.meshAt})`).toBe(0);
    }

    // 3. THE SUBJECT: no block inside the body, every right-click into it refused and spent nothing, and the player told.
    expect(held.inBody, `a block was left inside the player: ${JSON.stringify(held)}`).toEqual([]);
    for (const c of intoBody) {
      expect({ placed: c.placedNow, spent: c.stackBefore - c.stackAfter }, `a right-click into the body's cell ${c.placeCell} placed or spent (click ${JSON.stringify(c)})`).toEqual({ placed: null, spent: 0 });
    }
    const outside = clicks.filter((c) => c.button === 'right' && c.verb === 'place' && !c.placeInBody);
    expect(outside.length, 'SETUP: no right-click placed clear of the body').toBeGreaterThan(0);
    for (const c of outside) expect(c.placedNow, `a right-click clear of the body was refused (click ${JSON.stringify(c)})`).not.toBeNull();
    expect(await page.evaluate(() => window.__e2eRefusals.length), 'the refused right-click told the player nothing').toBeGreaterThan(0);

    // 4. AND THEY WALK OUT, each way, from where the burst left them.
    const after = { x: held.body[0], y: held.body[1], z: held.body[2] };
    await page.evaluate(() => window.__e2eWorldHold.release());
    await page.evaluate(sweepHostiles);
    for (const code of Object.keys(KEYS)) {
      const m = await walk(page, code, after);
      expect(m, `after the burst, ${code} walked ${m} m (baseline ${baseline[code]} m): the player is held (${JSON.stringify(await page.evaluate(readHold))})`).toBeGreaterThanOrEqual(WALK_MIN_M);
    }

    // 5. A SAVE FROM BEFORE THE FIX: a block around the camera, written as a load writes a save's placed blocks.
    // The cell is the camera's once the body is at rest, not the spot's: on smooth ground the burst's edits beside the
    // column can raise the surface under it, and the body put back at the spot's height rose a cell, standing on the
    // block written at the eye the spot gave, so no frame ever saw the eye boxed (#132's CI, 3/3 on every run).
    await page.evaluate(standAt, { ...spot.from, capMs });
    const boxed = await page.evaluate(async () => {
      const s = window.useGameStore.getState();
      if (!s.terrainWorker) return { why: 'SETUP: no terrain worker in the store' };
      const rb = s.playerRigidBodyRef.current;
      const cam = window.__threeCamera.position;
      const col = rb.collider(0);
      // The camera's cell once the camera has caught up with the body and that cell lies in the capsule: read straight
      // after the teleport, the camera can still be where the walk left it for a frame, and a block written there boxes
      // nothing (#132's CI on c9a8b17, 3/3: the cell was clear of the body).
      const camCell = () => [Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z)];
      const inCapsule = ([cx, cy, cz]) => {
        const t = rb.translation();
        return Math.hypot(Math.max(cx - t.x, 0, t.x - (cx + 1)), Math.max(cy - (t.y + col.halfHeight()), 0, (t.y - col.halfHeight()) - (cy + 1)),
          Math.max(cz - t.z, 0, t.z - (cz + 1))) < col.radius();
      };
      for (let still = 0, until = performance.now() + 3000, last = rb.translation().y; still < 5 && performance.now() < until;) {
        await new Promise((r) => requestAnimationFrame(() => r()));
        const t = rb.translation();
        const caught = Math.abs(cam.x - t.x) < 0.05 && Math.abs(cam.z - t.z) < 0.05 && inCapsule(camCell());
        still = Math.abs(t.y - last) < 0.003 && caught ? still + 1 : 0;
        last = t.y;
      }
      const cell = camCell();
      const t = rb.translation();
      if (!inCapsule(cell)) return { why: `SETUP: the camera's cell ${cell.join('_')} never lay in the body (body ${[t.x, t.y, t.z].map((v) => v.toFixed(2))}, camera ${[cam.x, cam.y, cam.z].map((v) => v.toFixed(2))})` };
      return { cell: cell.join('_') };
    });
    expect(boxed.why, boxed.why).toBeUndefined();
    // THE CLOSURE IS READ IN THE PAGE ON EVERY DRAWN FRAME, AND THE STANDING CLEAR COUNTED FROM IT, UNDER THE HOLD. The
    // stuck-in-rock watch runs on every frame in play, the held world's included (the Player loop hands it the frame's own
    // step; only the move is scaled by the hold), so it stands the player clear three readings after the block's collider
    // lands: a poll from node, a second apart, missed the closure on a runner drawing frames that fast (2026-12-07). Clear
    // of it: beside it, the nearest open spot a straight move through open cells reaches, or on the column's top where
    // none is (game/formFit.js).
    const boxedRun = await page.evaluate(boxedThenClear, { cell: boxed.cell, maxFrames: CLEAR_FRAMES, minWaitFrames: 30, minWaitMs: 30000 });
    expect(boxedRun.closedOn, `SETUP: the block written around the camera at ${boxed.cell} never closed in its collider (${JSON.stringify(boxedRun)})`).not.toBeNull();
    expect(boxedRun.at.inBody, `SETUP: the block written around the camera is not inside the body (${JSON.stringify(boxedRun)})`).toBe(true);
    await page.evaluate(() => window.__e2eWorldHold.release());
    const clear = await page.evaluate(readHold);
    console.log(`[place-clear] the block ${boxed.cell} closed round the eye on frame ${boxedRun.closedOn}, stood clear ${boxedRun.clearOn} of ${CLEAR_FRAMES} frames later: ${JSON.stringify({ closed: boxedRun.at, clear })}`);
    expect(boxedRun.clearOn, `the block written around the camera still held the player ${CLEAR_FRAMES} frames after it closed round them (${JSON.stringify({ boxedRun, clear })})`).not.toBeNull();
    expect(clear.inBody, `a placed block is still inside the body once it was stood clear (${JSON.stringify(clear)})`).toEqual([]);
    const freed = { x: clear.body[0], y: clear.body[1], z: clear.body[2] };
    // Stood beside the block, the player walks a metre every way but into it: the block the save holds is a block, and it
    // bars its own column (the walks face -z: W goes -z, S +z, A -x, D +x). Stood on its top, every way is open.
    const [bx, , bz] = boxed.cell.split('_').map(Number);
    const toBlock = [bx + 0.5 - freed.x, bz + 0.5 - freed.z];
    const ways = Object.keys(KEYS).filter((code) => WALK_DIRS[code][0] * toBlock[0] + WALK_DIRS[code][1] * toBlock[1] < 0.5);
    console.log(`[place-clear] stood clear ${JSON.stringify(toBlock)} from the block's middle: walking ${ways.join(', ')}`);
    expect(ways.length, `SETUP: more than the one way into the block is barred from the spot stood clear (${JSON.stringify({ freed, toBlock })})`).toBeGreaterThanOrEqual(3);
    for (const code of ways) {
      const m = await walk(page, code, freed);
      expect(m, `stood clear of the block, ${code} walked ${m} m: the player is held (${JSON.stringify(await page.evaluate(readHold))})`).toBeGreaterThanOrEqual(WALK_MIN_M);
    }
  });
});
