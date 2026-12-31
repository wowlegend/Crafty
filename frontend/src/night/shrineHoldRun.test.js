import { describe, it, expect, beforeEach } from 'vitest';
import { makeShrineHold, HOLD_NOTICE } from './shrineHoldRun.js';
import { HOLD, keeperOf, shrineWaves } from './shrineHold.js';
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

  const fell = (which = () => true) => { for (const m of r.placed) if (which(m)) m.health = 0; };
  /** Everyone placed falls, and the next wave comes. */
  const next = (t) => { fell(); r.at(t); r.at(t + HOLD.breathMs); };

  it('begins at the shrine, places wave 1 at once, aggroed on the crystal through the door as shrine, and each next one as the last falls', () => {
    expect(r.run.begin(SITE)).toEqual({ ok: true });
    expect(r.state.shrineHold).toMatchObject({ key: SITE.key, startedAt: 0, wave: 1, left: 3, outsideSince: null });
    expect(r.state.notes).toEqual([HOLD_NOTICE.begun]);
    const [w1, w2] = shrineWaves(0);
    expect(r.placed.map((m) => m.type)).toEqual([...w1]);
    for (const m of r.placed) {
      expect(m).toMatchObject({ source: 'shrine', holdKey: SITE.key, isAggro: true, marchX: SITE.x, marchZ: SITE.z, group: `hold#${SITE.key}#w0` });
    }
    r.at(19750);
    expect(r.placed).toHaveLength(w1.length);
    next(20000);
    expect(r.placed.map((m) => m.type)).toEqual([...w1, ...w2]);
    expect(r.state.notes).toEqual([HOLD_NOTICE.begun, HOLD_NOTICE.wave]);
  });

  it('a second try meets one keeper: whoever is left of the first is gone', () => {
    r.run.begin(SITE);
    next(1000); next(6000);
    const first = r.placed.find((m) => m.great);
    expect(first).toBeTruthy();
    r.set({ playerPosition: { x: SITE.x + 40, y: 60, z: SITE.z } });
    r.at(12000); expect(r.at(12000 + HOLD.graceMs)).toBe('failed');
    r.set({ playerPosition: { x: SITE.x, y: 60, z: SITE.z } });
    expect(r.run.begin(SITE)).toEqual({ ok: true });
    expect(r.mobs.filter((m) => m.health > 0 && m.great)).toEqual([]);
  });

  it('a member whose spot has a tree on it stands beside it, and holds nobody up', () => {
    const [w1, w2] = shrineWaves(0);
    let tree = null;
    r = rig({ refuse: (n, x, z) => { tree ??= [x, z]; return Math.hypot(x - tree[0], z - tree[1]) < 3; } });
    r.run.begin(SITE);
    for (let t = 250; t <= HOLD.longestMs + 1000; t += 250) r.at(t);
    expect(r.placed.map((m) => m.type)).toEqual([...w1, ...w2]);
    for (const m of r.placed) {
      const d = Math.hypot(m.position.x - SITE.x, m.position.z - SITE.z);
      expect(d).toBeGreaterThanOrEqual(HOLD.spawnRing[0] - 0.01);
      expect(d).toBeLessThanOrEqual(HOLD.spawnRing[1] + 0.01);
    }
  });

  it('the last wave brings the keeper, named and great; when it falls the shrine is lit and the rest dissolve', () => {
    r.run.begin(SITE);
    next(5000); next(10000);
    const keeper = r.placed.find((m) => m.great);
    expect(keeper).toMatchObject({ great: 'shrine', type: keeperOf(SITE.key, 0).type, nameKey: keeperOf(SITE.key, 0).nameKey });
    expect(r.state.notes.at(-1)).toBe(HOLD_NOTICE.keeper);
    expect(keeper.maxHealth).toBeGreaterThan(5 * Math.max(...r.placed.filter((m) => !m.great).map((m) => m.maxHealth)));
    expect(r.at(400000)).toBe(null);
    const rest = r.placed.filter((m) => m.health > 0 && !m.great);
    expect(rest.length).toBeGreaterThan(0);
    keeper.health = 0;
    expect(r.at(400250)).toBe('lit');
    expect(r.state.litShrines).toEqual([SITE.key]);
    expect(r.state.shrineHold).toBe(null);
    expect(rest.map((m) => [m.health, m.dyingUntil])).toEqual(rest.map(() => [0, 5000 + DEATH_DISSOLVE_MS]));
    expect(r.state.notes.at(-1)).toBe(HOLD_NOTICE.lit);
  });

  it('leaving the ring past the grace fails it, unlit, and the mobs stay to fight', () => {
    r.run.begin(SITE);
    r.set({ playerPosition: { x: SITE.x + HOLD.defendRadius + 1, y: 60, z: SITE.z } });
    r.at(1000);
    expect(r.state.shrineHold.outsideSince).toBe(1000);
    expect(r.at(1000 + HOLD.graceMs)).toBe('failed');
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

  it('a second try after a fall under its keeper has one keeper, and the shrine takes light when that one falls', () => {
    const keepers = () => r.placed.filter((m) => m.great && m.health > 0);
    r.run.begin(SITE);
    next(5000); next(10000);
    r.set({ isAlive: false });
    expect(r.at(12000)).toBe('failed');
    expect(keepers(), 'it stays, to fight').toHaveLength(1);
    r.set({ isAlive: true });
    r.at(40000);
    r.run.begin(SITE);
    const others = (m) => !m.great;
    fell(others); r.at(45000); r.at(47000); fell(others); r.at(50000); r.at(52000);
    expect(keepers()).toHaveLength(1);
    fell();
    expect(r.at(53000)).toBe('lit');
  });

  it('a member the door refuses waits, in order, and the wave line waits for its first mob', () => {
    let open = 3;
    r = rig({ refuse: (n) => n >= open });
    r.run.begin(SITE);
    next(5000);
    expect(r.placed).toHaveLength(3);
    expect(r.run.waiting).toBe(shrineWaves(0)[1].length);
    expect(r.state.notes).not.toContain(HOLD_NOTICE.wave);
    open = 5;
    r.at(8000); r.at(8250);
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
