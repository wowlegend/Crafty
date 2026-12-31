// A fight cannot be outwalked, and it lets go when it is over.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { tickWorldClock, isWorldFrozen } from './worldClock.js';
import { useGameStore } from '../store/useGameStore';
import { setActive } from '../input/inputState';
import { STANCE_CAPS, MIN_CLOSING_RATE, PURSUERS, pursuitSpeed, stanceVelocity, stanceStep, getStance, stanceFrame, stanceWalk, dodgeBurst, STALL_MS, CALM_MS } from './combatStance.js';
import { resetStance } from './stanceState.js';
import { BASE_MOVE_SPEED, moveVector } from './locomotion.js';
import { MAX_FRAME_STEP_SEC } from './frameStep.js';
import { DECOY, here } from './mobPrey.ts';
import { registerOreheart } from '../missions/caves/caves.ts';
import { registerSworn } from '../missions/secrets/knight.ts';

let nextId = 0;
const mob = ({ x, y = 0, z = 0, aggro = true, passive = false, health = 50, type = 'zombie', dyingUntil } = {}) => ({
  id: `m${++nextId}`, isMob: true, type, passive, isAggro: aggro, health, dyingUntil, position: { x, y, z },
});
const MOVING = (x, z) => ({ x, z, moving: true });
const STILL = { x: 0, z: 0, moving: false };
const MAN = { moveMult: 1 };

it('every pursuer closes on a player who backs off, and footwork outpaces them all', () => {
  expect(PURSUERS.length).toBeGreaterThan(0);
  for (const t of PURSUERS) {
    expect(pursuitSpeed(t) - STANCE_CAPS.retreat, t).toBeGreaterThanOrEqual(MIN_CLOSING_RATE - 1e-9);
    expect(STANCE_CAPS.strafe, t).toBeGreaterThan(pursuitSpeed(t));
  }
});

it('and so does every one that a mission brings', () => {
  registerOreheart(); registerSworn();
  for (const t of ['oreheart', 'sworn']) expect(pursuitSpeed(t) - STANCE_CAPS.retreat, t).toBeGreaterThanOrEqual(MIN_CLOSING_RATE - 1e-9);
});

describe('stanceVelocity', () => {
  const FORMS = [0.6, 1, 1.4], HEAVY = [1, 0.55];
  it('out of a fight it changes nothing', () => {
    expect(stanceVelocity(5, -3, NaN, NaN, 0)).toEqual({ x: 5, z: -3 });
  });
  it('in one it holds each part to its cap, whatever the heading: a form keeps its pace, but not away', () => {
    for (let d = 0; d < 360; d += 3) for (const m of FORMS) for (const h of HEAVY) for (const b of [0, 1.3, 2.9]) {
      const a = d * Math.PI / 180, ax = Math.cos(b), az = Math.sin(b), s = 14 * m * h;
      const o = stanceVelocity(Math.cos(a) * s, Math.sin(a) * s, ax, az, 1, m, h);
      const away = o.x * ax + o.z * az, side = -o.x * az + o.z * ax;
      expect(away).toBeLessThanOrEqual(STANCE_CAPS.retreat * h + 1e-9);
      expect(-away).toBeLessThanOrEqual(STANCE_CAPS.strafe * m * h + 1e-9);
      expect(Math.abs(side)).toBeLessThanOrEqual(STANCE_CAPS.strafe * m * h + 1e-9);
    }
    for (const m of FORMS) for (const h of HEAVY) {
      const s = 14 * m * h;
      expect(stanceVelocity(s, 0, 1, 0, 1, m, h).x).toBeCloseTo(STANCE_CAPS.retreat * h, 9);
      expect(stanceVelocity(-s, 0, 1, 0, 1, m, h).x).toBeCloseTo(-STANCE_CAPS.strafe * m * h, 9);
      expect(stanceVelocity(0, s, 1, 0, 1, m, h).z).toBeCloseTo(STANCE_CAPS.strafe * m * h, 9);
    }
  });
});

describe('stanceStep: who counts, and for how long', () => {
  const step = (mobs, now, player = { x: 0, y: 0, z: 0 }) => stanceStep(getStance(), mobs, player, now, 1 / 60);
  const counts = (mobs, now, player) => step(mobs, now, player).lastEngagedAt === now;
  const once = (over) => { resetStance(); return step([mob(over)], 0).engaged; };

  it('a hostile that hunts, within twelve metres across and the height it can strike at', () => {
    expect([once({ x: 11.9 }), once({ x: 11.9, y: 2 }), once({ x: 12.1 })]).toEqual([true, true, false]);
    const at = (type, y) => once({ x: 5, y, type });
    expect([at('zombie', 2.4), at('zombie', 2.6), at('zombie', -2.6), at('spider', 5.9), at('spider', 6.1)]).toEqual([true, false, false, true, false]);
    for (const over of [{ passive: true }, { aggro: false }, { health: 0 }, { dyingUntil: 123 }, { type: 'skeleton' }]) expect(once({ x: 5, ...over }), JSON.stringify(over)).toBe(false);
  });

  it('one that is after a friend, or after the likeness a rune left, holds nobody else', () => {
    const after = (prey) => { resetStance(); return step([{ ...mob({ x: 5 }), prey }], 0).engaged; };
    expect([undefined, 0, 2, DECOY].map(after)).toEqual([true, true, false, false]);
    here.id = 2;
    expect([0, 2].map(after), 'on that friend\'s own page').toEqual([false, true]);
    here.id = 0;
  });

  it('a stranded mob lets go after STALL_MS, though the player walks up to it or it flickers over the edge of the range', () => {
    resetStance();
    let h = [mob({ x: 8 })];
    for (let t = 0; t < STALL_MS; t += 100) expect(counts(h, t), `t=${t}`).toBe(true);
    expect(counts(h, STALL_MS + 100)).toBe(false);
    resetStance();
    for (let t = 0; t <= STALL_MS + 100; t += 100) counts(h, t, { x: t / 500, y: 0, z: 0 });
    expect(getStance().lastEngagedAt).toBeLessThanOrEqual(STALL_MS);
    resetStance();
    h = [mob({ x: 12.05 })];
    for (let t = 0, i = 0; t <= STALL_MS + CALM_MS + 100; t += 50, i++) step(h, t, { x: i % 2 ? 0.2 : 0, y: 0, z: 0 });
    expect(getStance().engaged).toBe(false);
  });

  it('one that closes by its own steps, or stands where it can hit, keeps counting', () => {
    resetStance();
    const m = mob({ x: 11 });
    for (let t = 0; t <= 5000; t += 100) { m.position.x = 11 - 0.6 * Math.floor(t / 1000); expect(counts([m], t), `t=${t}`).toBe(true); }
    for (const [type, x] of [['zombie', 3.4], ['moss_brute', 4.1], ['spider', 5.5]]) {
      resetStance();
      const h = [mob({ x, type })];
      for (let t = 0; t <= 5000; t += 100) expect(counts(h, t), `${type} t=${t}`).toBe(true);
    }
  });

  it('one that forgets the player and hunts again starts a new clock', () => {
    resetStance();
    const m = mob({ x: 8 });
    for (let t = 0; t <= 1400; t += 100) step([m], t);
    m.isAggro = false; step([m], 1450);
    m.isAggro = true;
    for (let t = 1500; t <= 2900; t += 100) expect(counts([m], t), `t=${t}`).toBe(true);
  });

  it('comes in quickly, holds through the calm, and eases out', () => {
    resetStance();
    const h = [mob({ x: 5 })];
    let f = 0;
    const tick = () => step(h, (f++) * 1000 / 60).w;
    for (let i = 0; i < 6; i++) tick();
    expect(getStance().w).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 7; i++) tick();
    expect(getStance().w).toBe(1);
    const left = f * 1000 / 60;
    h[0].position.x = 20;
    while (tick() === 1) expect(f, 'it never let go').toBeLessThan(600);
    expect(f * 1000 / 60 - left).toBeGreaterThan(CALM_MS - 50);
    for (let i = 0; i < 15; i++) tick();
    expect(getStance().w).toBeGreaterThan(0);
    for (let i = 0; i < 25; i++) tick();
    expect([getStance().w, getStance().threatId, getStance().awayX]).toEqual([0, null, 0]);
  });

  it('keeps its threat until another is a metre nearer, and looks away from it', () => {
    resetStance();
    const east = mob({ x: 5 }), west = mob({ x: -4.5 });
    step([east], 0);
    expect(step([east, west], 16).threatId).toBe(east.id);
    expect([getStance().awayX, getStance().gap]).toEqual([-1, 5]);
    west.position.x = -3.9;
    expect(step([east, west], 33).threatId).toBe(west.id);
    expect(getStance().awayX).toBe(1);
  });
});

// The player's own step may not take them from a husk faster than the retreat cap: at any frame rate, whatever they press. A straight step
// round the husk ends further out than it began, and the walk's easing leans outward when a strafe changes side.
describe('the walk in a fight, frame by frame, a husk closing', () => {
  const FRAMES = [1 / 120, 1 / 60, 1 / 30, 0.1, 0.25, 0.4];
  const every = (period, a, b) => (f, dt) => (Math.floor(f / Math.max(1, Math.round(period / dt))) % 2 === 0 ? a : b);
  const S = { moveB: true }, D = { moveR: true }, A = { moveL: true }, SD = { ...S, ...D }, SA = { ...S, ...A };
  const WALKS = {
    'S': { keys: () => S },
    'S+D': { keys: () => SD },
    'S+D with a heavy held': { keys: () => SD, walk: 0.55 },
    'D, A by turns': { keys: every(0.1, D, A) },
    'S+D, S+A by turns': { keys: every(0.1, SD, SA) },
    'S+D, S+A by turns, looking away': { keys: every(0.1, SD, SA), face: -1 },
    'S+D, S+A by turns, as the comet': { keys: every(0.1, SD, SA), form: 1.4 },
    'S+D, let go by turns': { keys: every(0.1, SD, {}) },
    'S, turning': { keys: () => S, turn: 6 },
  };
  function worst(dt, { keys, face = 1, walk = 1, form = 1, turn = 0 }) {
    resetStance();
    const husk = mob({ x: 0, y: 50.5, z: -3 }), body = { x: 0, y: 50.5, z: 0 };
    let vel = { x: 0, z: 0 }, most = -Infinity, judged = 0;
    for (let f = 0; f * dt < 3; f++) {
      const st = stanceFrame([husk], body, dt, 10000 + f * dt * 1000);
      const px = body.x - husk.position.x, pz = body.z - husk.position.z, g0 = Math.hypot(px, pz);
      const c = Math.cos(turn * f * dt), s = Math.sin(turn * f * dt);
      vel = stanceWalk(moveVector(-face * (px * c - pz * s), -face * (px * s + pz * c), keys(f, dt), BASE_MOVE_SPEED * form * walk), st, { moveMult: form }, walk, vel, dt);
      body.x += vel.x * dt; body.z += vel.z * dt;
      const dx = body.x - husk.position.x, dz = body.z - husk.position.z, g1 = Math.hypot(dx, dz);
      if (st.w === 1 && f * dt >= 0.3) { judged++; most = Math.max(most, (g1 - g0) / dt, (vel.x * px + vel.z * pz) / g0); }
      const step = Math.min(pursuitSpeed('zombie') * dt, Math.max(0, g1 - 1));
      husk.position.x += (dx / g1) * step; husk.position.z += (dz / g1) * step;
    }
    expect(judged, 'no frame of a joined fight was judged').toBeGreaterThan(0);
    return most;
  }
  for (const [name, how] of Object.entries(WALKS)) {
    it(name, () => {
      for (const dt of FRAMES) expect(worst(dt, how), `${Math.round(dt * 1000)} ms frames`).toBeLessThanOrEqual(STANCE_CAPS.retreat * (how.walk ?? 1) + 1e-9);
    });
  }
  it('backing straight off is not slowed below the cap', () => { for (const dt of FRAMES) expect(worst(dt, WALKS.S)).toBeCloseTo(STANCE_CAPS.retreat, 6); });
});

describe('a dodge out of a fight', () => {
  const st = { w: 1, awayX: 1, awayZ: 0, gap: 3 }, dt = 1 / 60;
  const run = (mv, v) => Array.from({ length: 8 }, () => +(v = stanceWalk(mv, st, MAN, 1, v, dt)).x.toFixed(6));
  it('runs down as anywhere else, where a walk as fast is pulled in at once', () => {
    expect(run(STILL, dodgeBurst(10, 0))).toEqual([8.5, 7, 5.5, 4, 2.5, 1, 0, 0]);
    expect(run(MOVING(14, 0), dodgeBurst(10, 0))).toEqual([8.5, 7, 5.5, 4, 2.5, 2, 2, 2]);
    expect(run(STILL, { x: 10, z: 0 })[0]).toBeCloseTo(STANCE_CAPS.retreat, 6);
  });
  it('and once it has, or its time is up, the walk is held again', () => {
    const ax = 0.6, az = 0.8, slant = { w: 1, awayX: ax, awayZ: az, gap: 3 }, k = 14 * Math.SQRT1_2;
    const sd = MOVING(k * (ax - az), k * (az + ax)), sa = MOVING(k * (ax + az), k * (az - ax));
    const after = (burst, first, n, then) => {
      let v = dodgeBurst(burst * ax, burst * az);
      for (let i = 0; i < n; i++) v = stanceWalk(first, slant, MAN, 1, v, dt);
      v = stanceWalk(then, slant, MAN, 1, v, dt);
      return v.x * ax + v.z * az;
    };
    expect(after(10, MOVING(14 * ax, 14 * az), 5, sd), 'settled').toBeLessThanOrEqual(STANCE_CAPS.retreat + 1e-9);
    expect(after(10.5, sd, 9, sa), 'its window over').toBeLessThanOrEqual(STANCE_CAPS.retreat + 1e-9);
  });
});

describe('stanceFrame: the fight waits with the world, and ends when it is over', () => {
  const BODY = { x: 0, y: 50.5, z: 0 };
  const husk = (x, z = 0) => mob({ x, y: 51.7, z });
  const engagedOn = (mobs) => {
    resetStance();
    let st;
    for (let t = 0; t <= 400; t += 16) st = stanceFrame(mobs, BODY, 1 / 60, t);
    expect([st.w, st.awayX], 'the fight was not joined').toEqual([1, 1]);
  };
  const next = (mobs, body = BODY) => { const { engaged, w, threatId } = stanceFrame(mobs, body, 1 / 60, 416); return [engaged, w, threatId]; };
  let wall = 3e9;
  const playing = () => { useGameStore.setState({ gameStarted: true, isAlive: true, hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0 }); setActive(true); };
  afterEach(() => { vi.restoreAllMocks(); playing(); tickWorldClock(wall += 1e6); useGameStore.setState({ gameStarted: false }); setActive(false); resetStance(); });

  it('a pause mid-fight neither strands the pursuer nor calms the fight', () => {
    resetStance();
    playing();
    wall += 1e6;
    const dt = 1 / 60, h = husk(-8);
    vi.spyOn(performance, 'now').mockImplementation(() => wall);
    const frame = () => { tickWorldClock(); if (!isWorldFrozen()) h.position.x += 3 * dt; stanceFrame([h], BODY, dt); wall += dt * 1000; };
    for (let i = 0; i < 60; i++) frame();
    setActive(false);
    for (let i = 0; i < 300; i++) frame();
    expect(isWorldFrozen(), 'the world was not held').toBe(true);
    setActive(true);
    frame();
    expect([getStance().engaged, getStance().w, getStance().threatId]).toEqual([true, 1, h.id]);
  });

  it('the last husk dead or gone ends it at once; with another near, it goes on with that one; a living one keeps the calm', () => {
    const h = husk(-3), other = husk(0, 6);
    engagedOn([h]);
    expect(next([])).toEqual([false, 0, null]);
    engagedOn([h, other]);
    h.health = 0;
    expect(next([h, other])).toEqual([true, 1, other.id]);
    expect(next([h])).toEqual([false, 0, null]);
    const live = husk(-3);
    engagedOn([live]);
    live.isAggro = false;
    expect(next([live])).toEqual([true, 1, live.id]);
  });

  it('a body moved further than anything could carry it leaves the fight behind', () => {
    const h = husk(-3);
    engagedOn([h]);
    expect(next([h], { x: 0, y: 120, z: 0 })).toEqual([false, 0, null]);
  });

  it('one long frame counts only the step it took', () => {
    resetStance();
    const h = husk(-8), dt = 1 / 60;
    let ms = 0, st;
    const frame = (worldMs, stepS, came) => { h.position.x += came; ms += worldMs; st = stanceFrame([h], BODY, stepS, ms); };
    for (let i = 0; i < 60; i++) frame(1000 * dt, dt, 3 * dt);
    const at = st.lastEngagedAt;
    frame(3500, MAX_FRAME_STEP_SEC, 0.3);
    expect([st.engaged, st.w, st.threatId]).toEqual([true, 1, h.id]);
    expect(st.lastEngagedAt - at).toBeCloseTo(MAX_FRAME_STEP_SEC * 1000, 6);
  });
});
