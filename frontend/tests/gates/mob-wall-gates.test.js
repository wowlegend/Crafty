import { describe, it, expect, beforeAll } from 'vitest';
import { findLocalPath, clampMove, STEP_UP, GRID, CLIMBERS, gridOrigin, settleOnGround, snapMob, heightGridAt } from '../../src/game/localPath.js';
import { buildMobPayload, applyMobUpdate } from '../../src/game/mobStateSync.js';
import { carriersOf } from './_srcWalk.js';
import { drainKnockback, KNOCKBACK_SHOVE_S } from '../../src/game/captureRest.js';
import { SHOULDER_RECOVER_MS } from '../../src/game/mobMovement.js';

/**
 * MOBS RESPECT WALLS (QUEUE P1; plan 2026-09-23-crafty-mob-wall-collision).
 *
 * The worker moved x, z with no height check and the main thread snapped y to the TOP surface (a ray cast
 * down from y = 255), so whenever A* found no path the mob walked straight at the player and rose onto the
 * wall — a player-built wall stopped nothing that was not already pathing around it.
 *
 * Two layers: the pure rules on synthetic 9x9 grids, then the REAL ai.worker.js driven across ticks over a
 * heightmap world, the grid rebuilt from the mob's own position every tick exactly as AIWorkerSystem builds
 * it and y snapped to the ground under it exactly as AIWorkerSystem snaps it.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh, each observed RED:
 *   W1 no partial path (an unreachable goal returns null)   W2 plausible-wrong: STEP_UP ignored in clampMove
 *   W3 the slide removed (a blocked diagonal freezes)        W4 climbers blocked too
 *   W5 the worker bypasses clampMove (the original defect)   W6 no sub-steps (a fast move jumps a thin wall)
 *   W7 plausible-wrong: points mapped to cells by round, not by the column the ground snap probes — the bug
 *      this file's first draft of clampMove actually had (it read 5.5 as column 6 and walked onto the wall)
 *   (review #4:) F1 plausible-wrong: gridOrigin back to round(x) - 4 (A* plans from the wall top at the face)
 *   F2 the worker maps path nodes to the column EDGE, not its centre   F3 A* cuts corners again (R5.2)
 *   F4 AIWorkerSystem frames its grid with round() again
 *   G1 settleOnGround ignores the step rule (the snap lifts any mover again)   G2 plausible-wrong: it refuses the
 *      move but still writes the wall-top y   G3 AIWorkerSystem snaps directly again (structural)
 *   (review #5:) H1 plausible-wrong: the corner rule checks only the climb INTO the orthogonal (the trench cut)
 *   H2 a refused mover keeps walking (isMoving not cleared)   H3 plausible-wrong: the own-column rise refused too
 *   H4 the shove ignores walls (the original R6.2)   H5 plausible-wrong: the shove checked only at its END
 *   H6 AIWorkerSystem drains without the probe (structural)
 *   (review #6, R7.1 — the snap, the grid and the drain now go through snapMob / heightGridAt / the FLOOR probe,
 *   and this file's harness calls the same two functions:) G3b AIWorkerSystem snaps with settleOnGround directly
 *   again   H6b it drains on the column-top probe again   F4b heightGridAt frames by round() again
 *   R57 the blocked-stop removed (a zombie at the wall walks in place) — SURVIVED the first time: nothing
 *      asserted isMoving; the unbroken-wall case now does. R57b plausible-wrong: "stopped" = moved exactly zero
 *      (the first fix — a zombie pressed into the wall at a shallow angle creeps millimetres and kept walking)
 *
 * BLIND SPOTS: movers that never pass the worker-reply snap (SquadAISystem allies set their own y) are not
 * covered; a heightmap world has no overhangs, so roofs and canopies are mob-floor-gates' job (R7.1) — and spawn
 * placement still reads the column top, so a mob can SPAWN on a canopy or a roof (QUEUE R7.9);
 * a refused knockback renders at the illegal spot for up to one AI tick (~66 ms) before it is pulled back; and
 * whether a siege against a built wall FEELS right needs a person playing.
 */

// ---- the pure rules -------------------------------------------------------------------------------------

/** A flat 9x9 grid at height h, with `walls` = [[gx, gz], ...] raised by `rise`. */
function grid(h = 50, walls = [], rise = 3) {
  const g = new Array(GRID * GRID).fill(h);
  for (const [gx, gz] of walls) g[gz * GRID + gx] = h + rise;
  return g;
}
const column = (gx, from = 0, to = 8, skip = []) => {
  const out = [];
  for (let gz = from; gz <= to; gz++) if (!skip.includes(gz)) out.push([gx, gz]);
  return out;
};
const through = (path, walls) => path.some(([x, z]) => walls.some(([wx, wz]) => wx === x && wz === z));

describe('findLocalPath — around a wall when it can, as close as it can get when it cannot', () => {
  it('a gap in the wall is routed through', () => {
    const walls = column(2, 0, 8, [7]);
    const p = findLocalPath(grid(50, walls), 4, 4, 0, 4);
    expect(p[0]).toEqual([4, 4]);
    expect(p[p.length - 1]).toEqual([0, 4]);
    expect(through(p, walls), 'the path went through the wall').toBe(false);
    expect(p.some(([x, z]) => x === 2 && z === 7), 'the path did not use the gap').toBe(true);
  });

  it('an UNBROKEN wall gives the path to the reachable cell nearest the goal — not null, not over the wall', () => {
    const walls = column(2);
    const p = findLocalPath(grid(50, walls), 4, 4, 0, 4);
    expect(p, 'no path at all: the mob would beeline at the wall').not.toBeNull();
    expect(through(p, walls)).toBe(false);
    expect(p[p.length - 1], 'the partial path does not end at the wall face nearest the goal').toEqual([3, 4]);
  });

  it('a lone block straight ahead is walked around, and a 1-block step is not a wall', () => {
    const p = findLocalPath(grid(50, [[3, 4]]), 4, 4, 0, 4);
    expect(p[p.length - 1]).toEqual([0, 4]);
    expect(through(p, [[3, 4]])).toBe(false);
    const step = findLocalPath(grid(50, [[3, 4]], 1), 4, 4, 0, 4);
    expect(step.length, 'a 1-block step was treated as a wall').toBe(5);
  });

  it('no cutting a corner between two walls — the mover could not follow it (review #4, R5.2)', () => {
    // Walls at (5,4) and (4,5), the diagonal (5,5) open: stepping (4,4) -> (5,5) sweeps through a wall column.
    const p = findLocalPath(grid(50, [[5, 4], [4, 5]]), 4, 4, 6, 6);
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i];
      if (ax !== bx && az !== bz) {
        expect([[bx, az], [ax, bz]].some(([x, z]) => (x === 5 && z === 4) || (x === 4 && z === 5)),
          `the path cut the corner (${ax},${az}) -> (${bx},${bz})`).toBe(false);
      }
    }
    expect(p[p.length - 1], 'no path around the corner at all').toEqual([6, 6]);
  });

  it('no cutting a corner past a TRENCH either — the climb out of it is the wall (review #5, R6.1)', () => {
    // Current 50, orthogonals (5,4) and (4,5) are 3-deep trenches at 47, the diagonal (5,5) at 50: stepping
    // (4,4) -> (5,5) sweeps through a trench and must climb 3 blocks out of it — clampMove refuses that.
    const g = grid(50);
    g[4 * GRID + 5] = 47; g[5 * GRID + 4] = 47;
    const p = findLocalPath(g, 4, 4, 6, 6);
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i];
      if (ax === 4 && az === 4) expect([bx, bz], 'the path cut the corner past the trench').not.toEqual([5, 5]);
    }
  });

  it('boxed in on every side, there is nowhere to go: null', () => {
    const ring = [[3, 3], [4, 3], [5, 3], [3, 4], [5, 4], [3, 5], [4, 5], [5, 5]];
    expect(findLocalPath(grid(50, ring), 4, 4, 0, 4)).toBeNull();
  });
});

describe('clampMove — no step up a wall, slide along it, any step down', () => {
  // The mob stands at world (0,0): the grid origin is (-4,-4), so cell gx = 5 is world column x in [1, 2), and a
  // point stands on the column the ground snap probes, floor(x + 0.1) — the wall starts at x = 0.9.
  const g = grid(50, column(5)); // a wall one column to the +x side
  const onWall = (m) => Math.floor(m.x + 0.1) >= 1;
  it('refuses a move into a cell more than STEP_UP above the mob\'s own', () => {
    expect(STEP_UP).toBe(1.25);
    const m = clampMove(g, 0, 0, 0.9, 0);
    expect(m.blocked).toBe(true);
    expect(onWall(m), `stepped onto the wall column at x ${m.x}`).toBe(false);
    expect(m.x, 'it did not even advance up to the wall').toBeGreaterThan(0.4);
  });

  it('slides along the free axis instead of freezing', () => {
    const m = clampMove(g, 0, 0, 0.9, 0.6);
    expect(onWall(m), `stepped onto the wall column at x ${m.x}`).toBe(false);
    expect(m.z, 'a blocked diagonal froze instead of sliding').toBeCloseTo(0.6, 6);
  });

  it('a FAST move (a charge, a long tick) cannot jump a one-column wall to the open ground beyond it', () => {
    const m = clampMove(g, 0, 0, 2.4, 0); // column 1 is the wall, column 2 is open ground again
    expect(m.blocked).toBe(true);
    expect(m.x, `the move jumped the wall to x ${m.x}`).toBeLessThan(0.9);
  });

  it('any step DOWN is allowed, and a climber goes anywhere', () => {
    const high = grid(55); high[4 * GRID + 4] = 55;
    const low = grid(50); low[4 * GRID + 4] = 55; // mob on a pillar
    expect(clampMove(low, 0, 0, 0.9, 0).blocked).toBe(false);
    expect(clampMove(g, 0, 0, 0.9, 0, true).blocked).toBe(false);
    expect(clampMove(high, 0, 0, 0.9, 0).blocked).toBe(false);
    expect(CLIMBERS.has('spider')).toBe(true);
    expect(CLIMBERS.has('zombie')).toBe(false);
  });
});

// ---- the REAL worker, across ticks ----------------------------------------------------------------------

const posted = [];
let onmessage;
beforeAll(async () => {
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { onmessage = fn; }, get onmessage() { return onmessage; } };
  await import('../../src/workers/ai.worker.js');
});

const GROUND = 50;
/** A world: flat ground, a wall 3 blocks high on the column x in [5, 6), for z in [zFrom, zTo], minus `gapZ`. */
const world = ({ zFrom = -40, zTo = 40, gapZ = [] } = {}) => (x, z) => {
  const cx = Math.floor(x + 0.1), cz = Math.floor(z + 0.1); // the probe's +0.1 seam jitter
  return cx === 5 && cz >= zFrom && cz <= zTo && !gapZ.includes(cz) ? GROUND + 3 : GROUND;
};
/** AIWorkerSystem's grid, through the call it makes (heightGridAt). A heightmap has no overhangs: floor = top. */
function gridAt(ground, e) {
  return heightGridAt(e.position.x, e.position.z, e.position.y - 0.5, (x, z) => ground(x, z));
}
const mob = (type, over = {}) => ({
  id: `${type}-1`, passive: false, type, position: { x: 10, y: GROUND + 0.5, z: 0 },
  isAggro: true, isMoving: false, targetX: 10, targetZ: 0, lastAttackTime: 0, windupUntil: 0,
  damage: 8, moveTimer: 0, speed: 1.2, rotation: 0, health: 60, maxHealth: 60, ...over,
});

/** Drive the loop; returns the highest ground the mob ever stood on, and where it ended up. */
function chase(e, ground, { ticks = 300, dt = 0.1, player = [0, GROUND, 0], noGrid = false } = {}) {
  let now = 1000, maxGround = -Infinity, minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < ticks; i++) {
    const payload = buildMobPayload(e, { speed: e.speed, heightGrid: noGrid ? null : gridAt(ground, e) });
    posted.length = 0;
    onmessage({ data: { type: 'TICK', playerPos: player, now, delta: dt, mobs: [payload], captureSeed: null } });
    const r = posted[posted.length - 1];
    for (const u of r.updates) applyMobUpdate(e, u);
    snapMob(e, (x, z) => ground(x, z), ground); // AIWorkerSystem's ground snap, the call it makes
    maxGround = Math.max(maxGround, ground(e.position.x, e.position.z));
    minX = Math.min(minX, e.position.x);
    maxX = Math.max(maxX, e.position.x);
    now += dt * 1000;
  }
  return { maxGround, minX, maxX, end: { x: e.position.x, z: e.position.z } };
}

describe('settleOnGround — the snap every mover passes through refuses a climb (review #4, R5.3/R5.6)', () => {
  const at = (x, y) => ({ type: 'zombie', position: { x, y, z: 0 } });
  it('the first snap is taken as is, and remembered', () => {
    const e = at(0, 99);
    expect(settleOnGround(e, 50)).toBe(false);
    expect([e.position.y, e.footX]).toEqual([50.5, 0]);
  });
  it('a shove or a step into a column more than STEP_UP up is REFUSED: back to the last footing, y untouched', () => {
    const e = at(0, 0); settleOnGround(e, 50);
    e.position.x = 1; // knocked into the wall column
    expect(settleOnGround(e, 53)).toBe(true);
    expect([e.position.x, e.position.y]).toEqual([0, 50.5]);
  });
  it('a 1-block step up and any step down are taken; a climber takes anything', () => {
    const e = at(0, 0); settleOnGround(e, 50);
    e.position.x = 1; expect(settleOnGround(e, 51)).toBe(false);
    e.position.x = 2; expect(settleOnGround(e, 40)).toBe(false);
    expect(e.position.y).toBe(40.5);
    const s = at(0, 0); settleOnGround(s, 50, true);
    s.position.x = 1; expect(settleOnGround(s, 60, true)).toBe(false);
  });
  it('a refused mover STOPS (isMoving off, a wanderer re-rolls) instead of walking into the wall every tick (review #5, R6.3)', () => {
    const e = { ...at(0, 0), isMoving: true, moveTimer: 3 }; settleOnGround(e, 50);
    e.position.x = 1;
    expect(settleOnGround(e, 53)).toBe(true);
    expect(e.isMoving).toBe(false);
    expect(e.moveTimer, 'a wanderer keeps its old heading into the wall until the timer runs out').toBe(0);
  });
  it('blocks placed on the mob\'s OWN column lift it rather than embedding it forever (review #5, R6.4)', () => {
    const e = at(0.3, 0); settleOnGround(e, 50);
    expect(settleOnGround(e, 52)).toBe(false); // same column, now 2 higher: a build footprint on the mob
    expect(e.position.y).toBe(52.5);
  });
  it('AIWorkerSystem snaps through it (weak, structural)', () => {
    expect(carriersOf(/snapMob\(entity, /)).toEqual(['systems/AIWorkerSystem.jsx']);
    expect(carriersOf(/settleOnGround\(/), 'a second snap path bypasses snapMob').toEqual(['game/localPath.js']);
    expect(carriersOf(/entity\.position\.y = groundY \+ 0\.5;/), 'an unchecked top-surface snap is back').toEqual([]);
  });
});

describe('a knockback shove respects walls where it happens (review #5, R6.2/R6.8)', () => {
  const wallAt5 = (x) => (Math.floor(x + 0.1) === 5 ? GROUND + 3 : GROUND);
  const shoved = (type, x, kx) => ({ type, health: 10, position: { x, y: GROUND + 0.5, z: 0 }, knockback: [kx, 0, 0] });
  // Impulses are x15 what they were: the shove is a fixed impulse * 4/60 now (R7.4), no longer * a long frame.
  it('a multi-block shove across a ONE-column wall stops at the wall — it does not land on the far side', () => {
    const e = shoved('zombie', 4.2, 60); // 60 * 4/60 = a 4 m shove: to x 8.2, past the wall
    drainKnockback([e], false, (x) => wallAt5(x));
    expect(e.position.x, `the shove crossed the wall to x ${e.position.x.toFixed(2)}`).toBeLessThan(4.9);
    expect(e.position.x, 'the shove did not move it at all').toBeGreaterThan(4.2);
  });
  it('open ground takes the whole shove; a climber takes it through the wall; no probe = the old free shove', () => {
    const open = shoved('zombie', 10, 30); drainKnockback([open], false, () => GROUND);
    expect(open.position.x).toBeCloseTo(12, 9);
    const spider = shoved('spider', 4.2, 60); drainKnockback([spider], false, (x) => wallAt5(x));
    expect(spider.position.x).toBeCloseTo(8.2, 9);
    const noProbe = shoved('zombie', 4.2, 60); drainKnockback([noProbe], false);
    expect(noProbe.position.x).toBeCloseTo(8.2, 9);
  });
  it('AIWorkerSystem drains with the live ground probe (weak, structural)', () => {
    expect(carriersOf(/drainKnockback\(mobsQuery\.entities, false, useGameStore\.getState\(\)\.getMobFloor\)/))
      .toEqual(['systems/AIWorkerSystem.jsx']);
  });
});

describe('ONE grid framing, everywhere that frames the grid (review #4, R5.1)', () => {
  it('the mob is always cell (4,4) of its own grid — including frac(x) in [0.5, 0.9)', () => {
    for (const x of [4.0, 4.49, 4.5, 4.6, 4.89, 4.9, -0.05, -0.6]) {
      const o = gridOrigin(x);
      expect(Math.floor(x + 0.1) - o, `x ${x}`).toBe(4);
    }
  });
  it('AIWorkerSystem builds the grid through gridOrigin, and no round()-framed grid is left anywhere (weak, structural)', () => {
    expect(carriersOf(/mobGridsAt\(e\.position\.x, /)).toEqual(['systems/AIWorkerSystem.jsx']); // mobGridsAt calls heightGridAt
    expect(carriersOf(/const ox = gridOrigin\(x\), oz = gridOrigin\(z\);/), 'heightGridAt frames by the mob\'s column').toEqual(['game/localPath.js']);
    expect(carriersOf(/Math\.round\([^)]*\)\s*-\s*4\b/), 'a round()-framed 9x9 grid is back').toEqual([]);
  });
});

describe('the real worker: a wall stops a zombie, a gap lets it through, a spider climbs', () => {
  it('an unbroken 3-high wall: the zombie never stands on it, and it actually came to the wall', () => {
    const z = mob('zombie');
    const r = chase(z, world());
    expect(r.minX, 'the zombie never approached — nothing below was tested').toBeLessThan(7);
    expect(r.maxGround, `the zombie walked up the wall (ended at ${r.end.x.toFixed(2)}, ${r.end.z.toFixed(2)})`)
      .toBeLessThanOrEqual(GROUND + STEP_UP);
    // ...and it WAITS there rather than playing its walk cycle in place against the wall (review #4, R5.7).
    expect(z.isMoving, 'stopped dead at the wall but still reporting isMoving').toBe(false);
  });

  it('a gap within reach: the zombie goes THROUGH it and reaches the player\'s side', () => {
    const r = chase(mob('zombie'), world({ gapZ: [3] }));
    expect(r.maxGround).toBeLessThanOrEqual(GROUND + STEP_UP);
    expect(r.minX, 'the zombie never got past the wall through the gap').toBeLessThan(4);
  });

  it('the same gap approached from the OTHER side (+x) — A* must plan from the column the mob stands on (review #4, R5.1)', () => {
    // Mirror image: the zombie starts at x = 0, the player at x = 10. Stopped at the wall's -x face, the zombie
    // stands at x in [4.1, 4.9); A* used to start from round(x) = 5 — the wall top — and plan straight over.
    const r = chase(mob('zombie', { position: { x: 0, y: GROUND + 0.5, z: 0 }, targetX: 0 }), world({ gapZ: [3] }),
      { player: [10, GROUND, 0] });
    expect(r.maxGround).toBeLessThanOrEqual(GROUND + STEP_UP);
    expect(r.maxX, 'the zombie never got past the wall through the gap from the -x side').toBeGreaterThan(6);
  });

  it('a mob ALREADY at the wall face with frac(x) in [0.5, 0.9) still routes to the gap (review #4, R5.1)', () => {
    // x = 4.6 stands on column 4 (the ground snap probes floor(x + 0.1)) right against the wall on column 5 —
    // but round(4.6) = 5, and A* used to start from THAT cell: the wall top, from which every way is down.
    for (const x0 of [4.55, 4.6, 4.75, 4.85]) {
      const r = chase(mob('zombie', { position: { x: x0, y: GROUND + 0.5, z: 0 }, targetX: x0 }), world({ gapZ: [3] }),
        { player: [10, GROUND, 0] });
      expect(r.maxGround).toBeLessThanOrEqual(GROUND + STEP_UP);
      expect(r.maxX, `a zombie starting at the wall face (x ${x0}) never found the gap`).toBeGreaterThan(6);
    }
  });

  // J1 seed 2 on fd6963a9: smooth ground dips toward the cube edge of the Hearth's raised band. Read at the column
  // corner, the dip sat 1.1 under the lip and A* planned straight at it; from the bottom of the dip the snap saw 1.6+
  // and refused, every tick, all night.
  it('a lip over a dip on smooth ground: the zombie reads the rise from its feet and goes round by the gap', () => {
    const dip = ({ gapZ = [3] } = {}) => (x, z) => {
      const px = x + 0.1, cx = Math.floor(px), cz = Math.floor(z + 0.1);
      if (gapZ.includes(cz) && (cx === 4 || cx === 5)) return GROUND + 1;
      if (cx === 5) return GROUND + 2;
      if (cx === 4) return GROUND + 1 - (px - 4);
      return cx < 4 ? GROUND + 1 : GROUND + 2;
    };
    const r = chase(mob('zombie', { position: { x: 0, y: GROUND + 1.5, z: 0 }, targetX: 0 }), dip(),
      { player: [12, GROUND + 2, 0] });
    expect(r.maxX, `the zombie wedged at the lip (ended at ${r.end.x.toFixed(2)}, ${r.end.z.toFixed(2)})`).toBeGreaterThan(7);
  });

  it('heightGridAt reads each column where a mob walks in it, and its own cell at its feet', () => {
    const seen = [];
    const g = heightGridAt(10.3, -2.3, 61.25, (x, z) => { seen.push([x, z]); return x + z; });
    expect(g[4 * GRID + 4], 'the own cell is not the feet').toBe(61.25);
    expect(seen.length, 'the own column was probed').toBe(GRID * GRID - 1);
    const ox = gridOrigin(10.3), oz = gridOrigin(-2.3);
    expect(g[0], 'cell (0, 0) not read at its cellCentre').toBeCloseTo(ox + 0.4 + oz + 0.4, 9);
    expect(g[8 * GRID + 3]).toBeCloseTo(ox + 3.4 + oz + 8.4, 9);
  });

  it('a brute\'s shoulder charge does not carry it over the wall either', () => {
    const r = chase(mob('moss_brute', { damage: 25, health: 220, maxHealth: 220 }), world());
    expect(r.minX).toBeLessThan(7);
    expect(r.maxGround).toBeLessThanOrEqual(GROUND + STEP_UP);
  });

  it('a mover with NO height grid (a wandering mob, the first aggro tick) is refused by the snap itself (review #4, R5.3)', () => {
    const r = chase(mob('zombie'), world(), { noGrid: true });
    expect(r.minX, 'the zombie never approached — nothing below was tested').toBeLessThan(7);
    expect(r.maxGround, `the grid-less zombie walked up the wall (ended at ${r.end.x.toFixed(2)})`).toBeLessThanOrEqual(GROUND + STEP_UP);
  });

  it('a spider climbs it, as spiders do', () => {
    const r = chase(mob('spider'), world());
    expect(r.minX, 'the spider was stopped by a wall it should climb').toBeLessThan(4);
  });
});

// ---- review #6 (QUEUE R7.4-R7.6, R7.8) -------------------------------------------------------------------

describe('a shove is a DISTANCE, not a frame-length (R7.4); it slides along a wall (R7.5); it probes per column (R7.6)', () => {
  const wallAt5 = (x) => (Math.floor(x + 0.1) === 5 ? GROUND + 3 : GROUND);
  it('the shove per unit of impulse is the 60 fps tuning, and a spider leap (impulse 15) carries 1 m at any frame rate', () => {
    expect(KNOCKBACK_SHOVE_S).toBeCloseTo(4 / 60, 12);
    const leap = { type: 'spider', health: 10, position: { x: 0, y: GROUND + 0.5, z: 0 }, knockback: [15, 0, 0] };
    drainKnockback([leap], false);
    expect(leap.position.x, 'the leap scaled with something other than the impulse').toBeCloseTo(1, 9);
  });
  it('a shove glancing along a wall SLIDES along it instead of stopping dead', () => {
    const e = { type: 'zombie', health: 10, position: { x: 4.2, y: GROUND + 0.5, z: 0.3 }, knockback: [60, 0, 60] }; // 4 m each way
    drainKnockback([e], false, (x) => wallAt5(x));
    expect(e.position.x, 'it crossed the wall').toBeLessThan(4.9);
    expect(e.position.z, `it stopped dead at the wall (z ${e.position.z.toFixed(2)}) instead of sliding along it`).toBeGreaterThan(4);
    // ...and the mirror: a wall ACROSS z, so it is the x-slide that must carry it (the case above only needs z).
    const f = { type: 'zombie', health: 10, position: { x: 0.3, y: GROUND + 0.5, z: 4.2 }, knockback: [60, 0, 60] };
    drainKnockback([f], false, (x, z) => (Math.floor(z + 0.1) === 5 ? GROUND + 3 : GROUND));
    expect(f.position.z, 'it crossed the wall').toBeLessThan(4.9);
    expect(f.position.x, `it stopped dead at the wall (x ${f.position.x.toFixed(2)}) instead of sliding along it`).toBeGreaterThan(4);
  });
  it('the floor is probed once per COLUMN the shove crosses, not per sub-step', () => {
    let calls = 0;
    const e = { type: 'zombie', health: 10, position: { x: 10.3, y: GROUND + 0.5, z: 0.3 }, knockback: [60, 0, 0] }; // 4 m: 5 columns
    drainKnockback([e], false, () => { calls++; return GROUND; });
    expect(e.position.x).toBeCloseTo(14.3, 9);
    expect(calls, `${calls} probes for a 4 m shove`).toBeLessThanOrEqual(5);
  });
  // R9.5 (review #8): every column was probed from the ORIGINAL feet. A shove that steps DOWN two blocks and then runs
  // under an overhang slab at the old feet height asked the overhang columns from inside the slab (Infinity: a wall)
  // and stopped, though the mob — now two blocks lower — walks under it.
  it('after stepping down, the next columns are judged from the floor it stands on, not the height it started at', () => {
    const floorAt = (x, z, feet) => {
      const cx = Math.floor(x + 0.1);
      if (cx <= 10) return GROUND;
      if (cx === 11) return GROUND - 2; // the step down
      return feet > GROUND - 1 ? Infinity : GROUND - 2; // under a slab: solid at the old feet, open two below
    };
    const e = { type: 'zombie', health: 10, position: { x: 10.3, y: GROUND + 0.5, z: 0.3 }, knockback: [60, 0, 0] }; // 4 m
    drainKnockback([e], false, floorAt);
    expect(e.position.x, `the shove stopped at x ${e.position.x.toFixed(2)}, at the overhang`).toBeCloseTo(14.3, 9);
    // The SAME column asked twice from two heights: a diagonal shove meets the overhang column (11, 1) from the upper
    // floor (refused), slides down the step into (11, 0), and asks (11, 1) again from below — where it is open. A
    // cache keyed by column alone replays the first refusal (S6 SURVIVED the case above, which never re-asks, and a
    // first version of this one, whose open ground let the shove step diagonally around the stale column — traced:
    // with the fix it runs the corridor to z 4.07, with the height-blind cache it stops at z 0.73).
    const diag = (x, z, feet) => {
      const cx = Math.floor(x + 0.1), cz = Math.floor(z + 0.1);
      if (cz <= 0) return cx <= 10 ? GROUND : GROUND - 2;
      if (cx !== 11) return Infinity; // walls at any height, either side of...
      return feet > GROUND - 1 ? Infinity : GROUND - 2; // ...a one-column corridor under an overhang, open from below
    };
    const d = { type: 'zombie', health: 10, position: { x: 10.4, y: GROUND + 0.5, z: 0.4 }, knockback: [60, 0, 60] };
    drainKnockback([d], false, diag);
    expect(d.position.z, `the shove never went under the overhang (z ${d.position.z.toFixed(2)}): a stale refusal was replayed`).toBeGreaterThan(1.5);
    // CONTROL: from the SAME start height, a column that really is a wall still stops it.
    const w = { type: 'zombie', health: 10, position: { x: 10.3, y: GROUND + 0.5, z: 0.3 }, knockback: [60, 0, 0] };
    drainKnockback([w], false, (x) => (Math.floor(x + 0.1) >= 12 ? Infinity : GROUND));
    expect(w.position.x).toBeLessThan(11.9);
  });

  // B1 (bake-off 2026-10-27, reproduced 8/8; = ultrareview U3): the shove above lands UNDER the overhang, but it
  // wrote only x/z, and the very next ground snap (snapMob, the one call per worker reply) judged the column from the
  // ORIGINAL feet — inside the slab — read a wall, and rewound the mob to the ledge it was knocked off. The R9.5 case
  // stopped at the shove, so it was green while the game undid it a tick later. This drives the SEAM: shove, then snap.
  it('the shove carries its floor to the next ground snap, which keeps the mob under the overhang', () => {
    const floorAt = (x, z, feet) => {
      const cx = Math.floor(x + 0.1);
      if (cx <= 10) return GROUND;
      if (cx === 11) return GROUND - 2;
      return feet > GROUND - 1 ? Infinity : GROUND - 2;
    };
    const top = (x) => (Math.floor(x + 0.1) >= 12 ? GROUND + 1 : floorAt(x, 0, GROUND - 2));
    // A mob already snapped on the ledge: its foot memory is the ledge column, as in the running game.
    const e = { type: 'zombie', health: 10, position: { x: 10.3, y: GROUND + 0.5, z: 0.3 }, footX: 10.3, footZ: 0.3, knockback: [60, 0, 0] };
    drainKnockback([e], false, floorAt);
    expect(e.position.x, 'SETUP: the shove itself no longer reaches under the overhang').toBeCloseTo(14.3, 9);
    const refused = snapMob(e, floorAt, top, 1000);
    expect(refused, `the snap refused the shove and rewound the mob to x ${e.position.x.toFixed(2)}`).toBe(false);
    expect(e.position.x, 'the mob left the spot the shove put it').toBeCloseTo(14.3, 9);
    expect(e.position.y, `the mob stands at y ${e.position.y} — on the slab, or inside it, not under it`).toBe(GROUND - 2 + 0.5);
    // CONTROL: a shove that stays on the ledge level leaves y where it was, and the snap keeps it there.
    const flat = { type: 'zombie', health: 10, position: { x: 4.3, y: GROUND + 0.5, z: 0.3 }, footX: 4.3, footZ: 0.3, knockback: [30, 0, 0] };
    drainKnockback([flat], false, () => GROUND);
    expect(flat.position.y).toBe(GROUND + 0.5);
    expect(snapMob(flat, () => GROUND, () => GROUND, 1000)).toBe(false);
    expect(flat.position.x).toBeCloseTo(6.3, 9);
  });
});

describe('after the snap refuses a move into a wall (R7.8)', () => {
  const wall = (x) => (Math.floor(x + 0.1) === 5 ? GROUND + 3 : GROUND);
  const top = (x, z) => wall(x, z);
  it('a CHARGE that meets the wall ends there, and the brute is winded — the punish window', () => {
    const b = { type: 'moss_brute', isAggro: true, position: { x: 4.4, y: GROUND + 0.5, z: 0 }, chargeAt: 900, chargeX: 12, chargeZ: 0, chargeReadyAt: 0 };
    snapMob(b, (x, z) => wall(x, z), top, 1000);
    b.position.x = 5.4; // the charge drives it into the wall
    expect(snapMob(b, (x, z) => wall(x, z), top, 1100)).toBe(true);
    expect([b.chargeAt, b.chargeX, b.chargeZ], 'the charge kept driving into the wall').toEqual([0, 0, 0]);
    expect(b.chargeReadyAt, 'not winded: no recovery was set').toBe(1100 + SHOULDER_RECOVER_MS);
  });
  it('R9.7: a refused charge with NO world clock throws, instead of a recovery that ended at world 0 + 1600', () => {
    const b = { type: 'moss_brute', isAggro: true, position: { x: 4.4, y: GROUND + 0.5, z: 0 }, chargeAt: 900, chargeX: 12, chargeZ: 0, chargeReadyAt: 0 };
    snapMob(b, (x, z) => wall(x, z), top, 1000);
    b.position.x = 5.4;
    expect(() => snapMob(b, (x, z) => wall(x, z), top), 'a forgotten clock was defaulted').toThrow(/world clock/);
  });
  it('a WANDERER heads back out, away from the wall, instead of re-rolling into it', () => {
    const w = { type: 'zombie', isAggro: false, isMoving: true, moveTimer: 2, position: { x: 4.4, y: GROUND + 0.5, z: 0 } };
    snapMob(w, (x, z) => wall(x, z), top, 0);
    w.position.x = 5.4;
    expect(snapMob(w, (x, z) => wall(x, z), top, 0)).toBe(true);
    expect(w.isMoving).toBe(true);
    expect(w.targetX, 'it was not sent AWAY from the wall').toBeLessThan(w.position.x - 3);
    expect(w.moveTimer).toBeGreaterThan(0);
  });
  it('a CHASING mob is left to A* and clampMove (stopped, not redirected)', () => {
    const c = { type: 'zombie', isAggro: true, isMoving: true, targetX: 9, targetZ: 0, position: { x: 4.4, y: GROUND + 0.5, z: 0 } };
    snapMob(c, (x, z) => wall(x, z), top, 0);
    c.position.x = 5.4;
    expect(snapMob(c, (x, z) => wall(x, z), top, 0)).toBe(true);
    expect([c.isMoving, c.targetX]).toEqual([false, 9]);
  });
});
