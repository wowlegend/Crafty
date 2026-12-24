import { describe, it, expect, beforeEach } from 'vitest';
import { makeShrineHold, HOLD_NOTICE } from './shrineHoldRun.js';
import { HOLD, shrineWaves } from './shrineHold.js';
import { outOfReach } from './holdReach.ts';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.js';

const SITE = { key: '2_-6', x: 40, z: -88 };

function rig({ refuse = () => false, mobsAt = [], holder = null } = {}) {
  let state = {
    isDay: true, nightCount: 0, isAlive: true, bossActive: false, litShrines: [], shrineHold: null,
    playerPosition: { x: SITE.x, y: 60, z: SITE.z }, notes: [],
  };
  state.addNotification = (k) => { state.notes.push(k); };
  state.lightShrine = (k) => { state = { ...state, litShrines: [...state.litShrines, k] }; };
  const mobs = mobsAt.map((m, i) => ({ id: 1000 + i, health: 10, isAggro: false, ...m }));
  let clock = 0;
  let nextId = 1;
  const placed = [];
  const run = makeShrineHold({
    getState: () => state,
    setState: (p) => { state = { ...state, ...p }; },
    spawn: (x, z, type, y, opts) => {
      if (refuse(placed.length, x, z)) return null;
      const m = { id: nextId++, type, position: { x, z }, health: 10, ...opts.tag, group: opts.group, source: opts.source };
      mobs.push(m);
      placed.push(m);
      return m.id;
    },
    mobs: () => mobs,
    now: () => clock,
    wallNow: () => 5000,
    holder,
  });
  return {
    run, mobs, placed,
    get state() { return state; },
    set: (p) => { state = { ...state, ...p }; },
    at: (t) => { clock = t; return run.tick(); },
  };
}

describe('the hold, with friends', () => {
  it('begins for the friend at the shrine while the world\'s own player lies dead, and for nobody when nobody lives', () => {
    const at = { x: SITE.x + 1, z: SITE.z, alive: true };
    const r = rig({ holder: () => at });
    r.set({ isAlive: false });
    at.alive = false;
    expect(r.run.begin(SITE)).toEqual({ ok: false, reason: 'dead' });
    at.alive = true;
    expect(r.run.begin(SITE)).toEqual({ ok: true });
  });
});

describe('the hold, run', () => {
  let r;
  beforeEach(() => { r = rig(); });

  it('begins at the shrine, places wave 1 at once and wave 2 at 44%, aggroed on the crystal through the door as shrine', () => {
    expect(r.run.begin(SITE)).toEqual({ ok: true });
    expect(r.state.shrineHold).toMatchObject({ key: SITE.key, startedAt: 0, durationMs: HOLD.durationMs, outsideSince: null });
    expect(r.state.notes).toEqual([HOLD_NOTICE.begun]);
    const [w1, w2] = shrineWaves(0);
    expect(r.placed.map((m) => m.type)).toEqual([...w1]);
    for (const m of r.placed) {
      expect(m).toMatchObject({ source: 'shrine', holdKey: SITE.key, isAggro: true, marchX: SITE.x, marchZ: SITE.z, group: `hold#${SITE.key}#w0` });
    }
    r.at(19750);
    expect(r.placed).toHaveLength(w1.length);
    r.at(19800);
    expect(r.placed.map((m) => m.type)).toEqual([...w1, ...w2]);
    expect(r.state.notes).toEqual([HOLD_NOTICE.begun, HOLD_NOTICE.wave]);
  });

  it('a member whose spot has a tree on it stands beside it, and holds nobody up', () => {
    const [w1, w2] = shrineWaves(0);
    let tree = null;
    r = rig({ refuse: (n, x, z) => { tree ??= [x, z]; return Math.hypot(x - tree[0], z - tree[1]) < 3; } });
    r.run.begin(SITE);
    for (let t = 250; t <= 20000; t += 250) r.at(t);
    expect(r.placed.map((m) => m.type)).toEqual([...w1, ...w2]);
    for (const m of r.placed) {
      const d = Math.hypot(m.position.x - SITE.x, m.position.z - SITE.z);
      expect(d).toBeGreaterThanOrEqual(HOLD.spawnRing[0] - 0.01);
      expect(d).toBeLessThanOrEqual(HOLD.spawnRing[1] + 0.01);
    }
  });

  it('held to the end: the shrine is lit, its mobs dissolve without a reward, and the hold is over', () => {
    r.run.begin(SITE);
    r.at(20000);
    expect(r.at(45000)).toBe('lit');
    expect(r.state.litShrines).toEqual([SITE.key]);
    expect(r.state.shrineHold).toBe(null);
    expect(r.placed.map((m) => [m.health, m.dyingUntil])).toEqual(r.placed.map(() => [0, 5000 + DEATH_DISSOLVE_MS]));
    expect(r.state.notes.at(-1)).toBe(HOLD_NOTICE.lit);
  });

  it('leaving the ring past the grace fails it, unlit, and the mobs stay to fight', () => {
    r.run.begin(SITE);
    r.set({ playerPosition: { x: SITE.x + 15, y: 60, z: SITE.z } });
    r.at(1000);
    expect(r.state.shrineHold.outsideSince).toBe(1000);
    expect(r.at(4000)).toBe('failed');
    expect(r.state.litShrines).toEqual([]);
    expect(r.state.shrineHold).toBe(null);
    expect(r.state.notes.at(-1)).toBe(HOLD_NOTICE.left);
    expect(r.placed.every((m) => m.health > 0)).toBe(true);
  });

  it('a fall fails it with its own line', () => {
    r.run.begin(SITE);
    r.set({ isAlive: false });
    expect(r.at(500)).toBe('failed');
    expect(r.state.notes.at(-1)).toBe(HOLD_NOTICE.fell);
  });

  it('a member the door refuses waits, in order, and the wave line waits for its first mob', () => {
    let open = 0;
    r = rig({ refuse: (n) => n >= open });
    open = 3;
    r.run.begin(SITE);
    r.at(19800);
    expect(r.placed).toHaveLength(3);
    expect(r.run.waiting).toBe(shrineWaves(0)[1].length);
    expect(r.state.notes).not.toContain(HOLD_NOTICE.wave);
    open = 5;
    r.at(20000);
    expect(r.placed.map((m) => m.type)).toEqual([...shrineWaves(0)[0], ...shrineWaves(0)[1].slice(0, 2)]);
    expect(r.state.notes).toContain(HOLD_NOTICE.wave);
  });

  it('a load in its middle drops it without lighting the shrine', () => {
    r.run.begin(SITE);
    r.set({ shrineHold: null });
    expect(r.at(45000)).toBe('dropped');
    expect(r.state.litShrines).toEqual([]);
    expect(r.run.begin(SITE)).toEqual({ ok: true });
  });

  it('refuses to start where it cannot, and starts nothing', () => {
    r.set({ bossActive: true });
    expect(r.run.begin(SITE)).toEqual({ ok: false, reason: 'dragon' });
    expect(r.state.notes).toEqual([HOLD_NOTICE.dragon]);
    expect(r.state.shrineHold).toBe(null);
    expect(r.placed).toHaveLength(0);
  });

  it('makes room under the cap: the farthest of the day\'s calm mobs dissolves, never one that hunts or one that guards', () => {
    const far = (dx, extra = {}) => ({ position: { x: SITE.x + dx, z: SITE.z }, ...extra });
    const full = Array.from({ length: 14 }, (_, i) => far(50 + i, { natural: true }));
    r = rig({ mobsAt: [...full, far(200, { natural: true, isAggro: true }), far(300, { mission: 'maps' })] });
    r.run.begin(SITE);
    const gone = r.mobs.filter((m) => m.id >= 1000 && m.health === 0);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.every((m) => !m.isAggro && !m.mission)).toBe(true);
    const kept = r.mobs.filter((m) => m.id >= 1000 && m.health > 0 && !m.isAggro && !m.mission);
    expect(Math.max(...gone.map((m) => m.position.x))).toBeGreaterThan(Math.max(...kept.map((m) => m.position.x), 0));
  });
});

describe('a holder nothing can get at', () => {
  const LAND = 40, light = { x: 0, z: 0 };
  /** Flat land with these cells built on it, and the shrine's own stones at (0, 0). */
  const ground = (cells) => {
    const built = (x, y, z) => cells.has(`${Math.floor(x)}_${Math.floor(y)}_${Math.floor(z)}`);
    return { landAt: () => LAND, built, cast: (from, d, far) => { for (let t = 0; t < far; t += 0.05) { const x = from.x + d.x * t, z = from.z + d.z * t; if (built(x, from.y, z) || Math.hypot(x, z) < 1) return t; } return null; } };
  };
  /** A wall two high round the block `x0..x1`, `z0..z1`, less the cells in `gap`. */
  const walls = (x0, x1, z0, z1, gap = []) => {
    const out = new Set();
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) for (const y of [LAND, LAND + 1]) out.add(`${x}_${y}_${z}`);
    for (const k of gap) for (const y of [LAND, LAND + 1]) out.delete(`${k[0]}_${y}_${k[1]}`);
    return out;
  };
  const eye = (x, z, up = 0) => ({ x, y: LAND + up + 1.7, z });
  const says = (cells, at) => outOfReach(at, light, HOLD.defendRadius, ground(cells));

  it('is up on a tower, a kite or a line, in a hole, or walled in by their own blocks; a wall to fight behind is none of these', () => {
    expect([says(new Set(), eye(4, 4)), says(new Set(), eye(4, 4, 1.4)), says(new Set(), eye(0.5, 1.5))]).toEqual([null, null, null]);
    expect([says(new Set(), eye(4, 4, 9)), says(new Set(), eye(4, 4, -4))]).toEqual(['high', 'shut']);
    expect([says(walls(3, 5, 3, 5), eye(4.5, 4.5)), says(walls(-6, 6, -6, 6), eye(3, 3))]).toEqual(['shut', 'shut']);
    expect([says(walls(-6, 6, -6, 6, [[-1, 6], [0, 6], [1, 6]]), eye(0.5, 3)), says(walls(3, 3, -5, 5), eye(1.5, 0.5))]).toEqual([null, null]);
  });

  it('loses the hold after the same grace as one who leaves the ring, is told why, and keeps it by coming back', () => {
    const at = { x: SITE.x + 3, z: SITE.z, alive: true, out: null }, r = rig({ holder: () => at });
    r.run.begin(SITE);
    at.out = 'high';
    r.at(1000);
    expect(r.state.shrineHold).toMatchObject({ outsideSince: 1000, away: 'high' });
    at.out = null;
    r.at(1000 + HOLD.graceMs - 1);
    expect(r.state.shrineHold).toMatchObject({ outsideSince: null, away: null });
    at.out = 'shut';
    r.at(9000);
    expect(r.at(9000 + HOLD.graceMs)).toBe('failed');
    expect(r.state.notes.at(-1)).toBe(HOLD_NOTICE.lost);
  });
});
