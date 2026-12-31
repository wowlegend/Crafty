// What the monsters' mind promises a player, played out tick by tick through the same payload the worker gets.
import { describe, it, expect } from 'vitest';
import { think } from './mobBrain.ts';
import { KINDS } from './mobMoves.ts';
import { dozes, startle, WAKING_MS } from './wildLife.ts';
import { buildMobPayload, applyMobUpdate } from './mobStateSync.ts';
import { DECOY } from './mobPrey.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { registerSworn } from '../missions/secrets/knight.ts';
import { registerCreatureTypes } from './creatures.ts';
import { registerOreheart } from '../missions/caves/caves.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { moveSpeed } from './locomotion.ts';
import { HEAVY_WALK_MULT } from './heavyAttack.ts';
import { STANCE_CAPS, PURSUERS } from './combatStance.js';

const DT = 1 / 15;
const EYE = 1; // a monster stands with its middle at 0.5 and the player's eye is a little over that

function mob(type, x, z, more = {}) {
  const d = MOB_TYPES[type];
  return {
    id: more.id ?? `${type}@${x},${z}`, type, passive: false, position: { x, y: 0.5, z }, rotation: 0, health: d.health, maxHealth: d.health,
    damage: d.damage, speed: d.speed, isAggro: true, isMoving: false, targetX: x, targetZ: z, lastAttackTime: 0, windupUntil: 0, moveTimer: 0, ...more,
  };
}

/** `seconds` of a fight. `player(t, mobs, last)` moves `at`; `each(t, mobs, reply)` looks on. Returns every blow as it was sent. */
function fight(mobs, { seconds = 12, turns = 2, at = { x: 0, y: EYE, z: 0 }, player = null, each = null, seen = () => ({}) } = {}) {
  const blows = [];
  let last = null, was = { ...at };
  for (let i = 0; i < seconds / DT; i++) {
    const now = 100_000 + i * DT * 1000;
    player?.(i * DT, mobs, last);
    const foe = { id: 0, ...at, vx: (at.x - was.x) / DT, vz: (at.z - was.z) / DT };
    was = { ...at };
    last = think({ type: 'TICK', playerPos: [at.x, at.y, at.z], players: [foe], now, delta: DT, turns,
      mobs: mobs.map((m) => buildMobPayload(m, { heightGrid: null, now, ...seen(m) })) });
    last.updates.forEach((u) => applyMobUpdate(mobs.find((m) => m.id === u.id), u));
    for (const a of last.attacks) blows.push({ t: i * DT, ...a });
    each?.(i * DT, mobs, last);
  }
  return blows;
}
const HURT = new Set(['melee', 'projectile']);
const hurts = (blows) => blows.filter((b) => HURT.has(b.type) && b.damage > 0);
const off = (m, at = { x: 0, z: 0 }) => Math.hypot(m.position.x - at.x, m.position.z - at.z);
const KINDS_FOUGHT = Object.keys(KINDS);

registerSworn();
registerCreatureTypes();
registerOreheart();
describe('beasts nobody is after', () => {
  const herd = (type) => Array.from({ length: 12 }, (_, i) => mob(type, 30 + i * 3, 0, { id: `cow-${i}`, passive: true, isAggro: false, moveTimer: i * 0.3 }));
  /** Metres each has walked in `seconds`, with a player at `x`. */
  const walked = (night, x, seconds = 40, type = 'cow') => {
    const cows = herd(type), went = cows.map(() => 0);
    let was = cows.map((m) => ({ ...m.position }));
    for (let i = 0; i < seconds / DT; i++) {
      const now = 5_000_000 + i * DT * 1000;
      const { updates } = think({ type: 'TICK', playerPos: [x, EYE, 0], now, delta: DT, night, mobs: cows.map((m) => buildMobPayload(m, { heightGrid: null, now })) });
      updates.forEach((u) => applyMobUpdate(cows.find((m) => m.id === u.id), u));
      cows.forEach((m, k) => { went[k] += Math.hypot(m.position.x - was[k].x, m.position.z - was[k].z); });
      was = cows.map((m) => ({ ...m.position }));
    }
    return went;
  };
  const still = (went) => went.filter((m) => m < 0.5).length;

  it('stroll by day, and most lie where they are at night', () => {
    expect(still(walked(false, 0))).toBeLessThan(5);
    expect(still(walked(true, 0))).toBeGreaterThan(5);
  });
  it('are up and about at night too with a player among them', () => { expect(still(walked(true, 45, 60).slice(4, 7))).toBeLessThan(3); });
  it('but the legends walk their lands all night, which is when they come', () => {
    for (const type of ['ashwhale', 'aurorel', 'thunderstilt', 'orrery']) expect(Math.min(...walked(true, 0, 60, type)), type).toBeGreaterThan(5);
  });
});

describe('the dark sleeps by day', () => {
  /** A husk the wild set down, asleep at the start of a tick by day. */
  const sleeper = () => { for (let i = 0; ; i++) { const m = mob('zombie', 0, 0, { id: 500 + i, isAggro: false, natural: true }); if (dozes(m, 100, 100_000, false) && dozes(m, 100 + 8, 108_000, false)) return m; } };
  /** How near a player comes who walks up to it at `mps` before it turns on them, metres; null for one it never hears before they touch. */
  const heardAt = (mps, night = false, more = {}) => {
    const m = Object.assign(sleeper(), more);
    for (let i = 0; i < 25 / DT; i++) {
      const x = 14 - i * DT * mps, now = 100_000 + i * DT * 1000;
      if (x < 0.8) return null;
      const { updates } = think({ type: 'TICK', playerPos: [x, EYE, 0], players: [{ id: 0, x, y: EYE, z: 0, vx: -mps, vz: 0 }], now, delta: DT, night, mobs: [buildMobPayload(m, { heightGrid: null, now })] });
      applyMobUpdate(m, updates[0]);
      if (m.isAggro) return x;
    }
    return null;
  };

  it('who goes softly gets to one before it wakes, and who runs does not', () => {
    const run = moveSpeed({ moveMult: 1 });
    expect(heardAt(run)).toBeGreaterThan(8);
    // Keys have one pace, the run: a heavy blow held ready slows it, or the guard (fight/playerFight.ts), as for the giant of a cave.
    for (const soft of [0.9, run * HEAVY_WALK_MULT, run * 0.5]) expect(heardAt(soft * 1.08), `${soft} m/s`).toBeLessThan(4.2);
    expect(heardAt(0.9, true), 'at night it is up, and sees you').toBeGreaterThan(12);
    expect(heardAt(0.9, false, { natural: false }), 'a mission\'s own never sleep').toBeGreaterThan(12);
  });

  it('one that wakes strikes nobody until it is on its feet, and keeps after them then', () => {
    const m = sleeper(), blows = [];
    let woke = 0;
    for (let i = 0; i < 6 / DT; i++) {
      const now = 100_000 + i * DT * 1000, { updates, attacks } = think({ type: 'TICK', playerPos: [1.6, EYE, 0], now, delta: DT, mobs: [buildMobPayload(m, { heightGrid: null, now })] });
      applyMobUpdate(m, updates[0]);
      if (m.isAggro && !woke) woke = now;
      if (woke && now < woke + WAKING_MS) expect(m.windupUntil).toBe(0);
      blows.push(...attacks.map(() => now));
    }
    expect(m.isAggro).toBe(true);
    expect(blows.length).toBeGreaterThan(0);
    expect(blows[0]).toBeGreaterThan(woke + WAKING_MS);
  });

  it('one struck from further than it hears a step is up and after whoever did it', () => {
    const m = sleeper();
    startle(m, 100, 100_000, false);
    let near = 12;
    for (let i = 0; i < 4 / DT; i++) {
      const now = 100_000 + i * DT * 1000, { updates } = think({ type: 'TICK', playerPos: [12, EYE, 0], now, delta: DT, mobs: [buildMobPayload(m, { heightGrid: null, now })] });
      applyMobUpdate(m, updates[0]);
      near = 12 - m.position.x;
    }
    expect(m.isAggro).toBe(true);
    expect(near).toBeLessThan(8);
  });

  it('a fight near by wakes it, from further than it hears a step', () => {
    const m = sleeper(), other = mob('zombie', 9, 0, { id: 7 });
    const { updates } = think({ type: 'TICK', playerPos: [12, EYE, 0], now: 100_000, delta: DT, mobs: [m, other].map((e) => buildMobPayload(e, { heightGrid: null, now: 100_000 })) });
    expect(updates[0].isAggro).toBe(true);
  });
});

describe('every kind fights', () => {
  it.each(KINDS_FOUGHT)('a %s hurts a player who only stands there, and says so at least a quarter of a second before', (type) => {
    const m = mob(type, 9, 0);
    let told = -1;
    const waits = [];
    const blows = fight([m], { seconds: 14, each: (t, _, reply) => {
      if (m.actPhase === 'windup' && m.act !== 'hop' && told < 0) told = t;
      if (told >= 0 && m.actPhase !== 'windup') { waits.push(t - told); told = -1; }
      expect(reply.updates).toHaveLength(1);
    } });
    const landed = blows.filter((b) => b.damage > 0);
    expect(landed.length, 'it never struck').toBeGreaterThan(1);
    expect(landed.length, 'it never let up').toBeLessThan(12);
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(0.25);
  });

  it('a player who walks backward in the fighting stance is still caught, by every one that hunts and from however far off', () => {
    const got = PURSUERS.flatMap((type) => [4.4, 5.2, 7].map((gap) => {
      const at = { x: 0, y: EYE, z: 0 };
      const m = mob(type, gap, 0);
      const blows = fight([m], { seconds: 14, at, player: () => {
        const d = off(m, at) || 1; at.x -= ((m.position.x - at.x) / d) * STANCE_CAPS.retreat * DT; at.z -= ((m.position.z - at.z) / d) * STANCE_CAPS.retreat * DT;
      } });
      return [`${type} from ${gap} m`, blows.some((b) => b.damage > 0)];
    }));
    expect(got.length).toBeGreaterThan(15);
    expect(got.filter(([, hit]) => !hit)).toEqual([]);
  });
});

describe('a crowd takes turns', () => {
  const ring = (type, n, r = 8) => Array.from({ length: n }, (_, i) => mob(type, Math.cos((i / n) * 6.283) * r, Math.sin((i / n) * 6.283) * r, { id: `${type}${i}` }));
  /** Those with a blow on its way: telling, dashing, or walking in with the turn. */
  const at = (mobs) => mobs.filter((m) => m.act && m.actPhase !== 'rest').length;

  it('of eight husks no more than two come at once, and every one of them gets its turn', () => {
    const mobs = ring('zombie', 8);
    let most = 0;
    const struck = new Set();
    const blows = fight(mobs, { seconds: 30, each: () => { most = Math.max(most, at(mobs)); } });
    for (const b of hurts(blows)) struck.add(b.id);
    expect(most).toBe(2);
    expect(struck.size, 'some never fought').toBeGreaterThanOrEqual(7);
  });

  it('three at once where the night asks for three', () => {
    const mobs = ring('zombie', 8);
    let most = 0;
    fight(mobs, { seconds: 12, turns: 3, each: () => { most = Math.max(most, at(mobs)); } });
    expect(most).toBe(3);
  });

  it('one fewer at a player who is nearly down', () => {
    const mobs = ring('zombie', 8);
    let most = 0;
    const blows = fight(mobs, { seconds: 20, at: { x: 0, y: EYE, z: 0, low: true }, each: () => { most = Math.max(most, at(mobs)); } });
    expect(most).toBe(1);
    expect(hurts(blows).length, 'and still they come').toBeGreaterThan(3);
  });

  it('no two tells begin in the same moment', () => {
    const mobs = ring('zombie', 6);
    const began = [];
    const was = new Map();
    fight(mobs, { seconds: 20, turns: 3, each: (t) => {
      // A second swing on the heels of the first is one monster's string, not two at once.
      for (const m of mobs) { if (m.actPhase === 'windup' && was.get(m.id) !== 'windup') began.push(t); was.set(m.id, m.actPhase); }
    } });
    began.sort((a, b) => a - b);
    expect(began.length).toBeGreaterThan(8);
    for (let i = 1; i < began.length; i++) expect(began[i] - began[i - 1]).toBeGreaterThan(0.1);
  });

  it('those who wait stand round the player, not in a heap', () => {
    const mobs = Array.from({ length: 6 }, (_, i) => mob('zombie', 9 + i * 0.3, i * 0.3, { id: `z${i}` }));
    fight(mobs, { seconds: 9 });
    const angles = mobs.map((m) => Math.atan2(m.position.z, m.position.x)).sort((a, b) => a - b);
    const gaps = angles.map((a, i) => (i ? a - angles[i - 1] : a + Math.PI * 2 - angles.at(-1)));
    expect(Math.max(...gaps), 'they all stand on one side').toBeLessThan(Math.PI * 1.25);
    for (const a of mobs) for (const b of mobs) if (a !== b) expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)).toBeGreaterThan(0.45);
  });
});

describe('a tell can be answered', () => {
  // Steps aside once the aim has settled: the last third of the tell, which is what a person sees and answers.
  const dodger = (m, at) => (t, _, last) => {
    if (m.actPhase !== 'windup' || !last) return;
    const now = 100_000 + t * 1000;
    if (now - m.actAt > 0.7 * m.windupMs && !m.stepped) { m.stepped = true; const a = Math.atan2(at.z - m.position.z, at.x - m.position.x) + Math.PI / 2; at.x += Math.cos(a) * 3.6; at.z += Math.sin(a) * 3.6; }
  };
  it.each(['zombie', 'spider', 'duskhound', 'moss_brute', 'skitterling'])('a dodge to the side in the last third of a %s\'s dash is clear of it', (type) => {
    const dash = Object.entries(KINDS[type].moves).find(([, v]) => v.how === 'dash');
    const at = { x: 0, y: EYE, z: 0 };
    const m = mob(type, (dash[1].from + dash[1].to) / 2, 0);
    let dashes = 0, hit = 0;
    fight([m], { seconds: 25, at, player: (t, mobs, last) => {
      if (!m.act) m.stepped = false;
      if (m.act === dash[0]) dodger(m, at)(t, mobs, last);
    }, each: (_, __, reply) => {
      if (m.act === dash[0] && m.actPhase === 'rest' && !m.counted) { dashes++; m.counted = true; }
      if (m.act !== dash[0]) m.counted = false;
      if (m.act === dash[0] && reply.attacks.some((a) => a.type === 'melee')) hit++;
    } });
    expect(dashes, 'SETUP: it never dashed').toBeGreaterThan(0);
    expect(hit).toBe(0);
  });

  it('a stagger ends the blow that was coming, and it does not come again at once', () => {
    const m = mob('zombie', 1.8, 0);
    let when = -1;
    const blows = fight([m], { seconds: 2, each: (t) => { if (when < 0 && m.actPhase === 'windup') { when = t; m.staggerUntil = 100_000 + t * 1000 + 500; } } });
    expect(when).toBeGreaterThanOrEqual(0);
    expect(hurts(blows).filter((b) => b.t < when + 0.9)).toEqual([]);
  });

  it('a tell is never carried from one fight into the next', () => {
    const at = { x: 0, y: EYE, z: 0 };
    const m = mob('zombie', 1.8, 0);
    let gone = -1;
    const blows = fight([m], { seconds: 4, at, player: (t) => {
      if (gone < 0 && m.actPhase === 'windup') { gone = t; at.x = 500; } else if (gone >= 0 && t > gone + 0.8) at.x = 0;
    } });
    expect(gone).toBeGreaterThanOrEqual(0);
    expect(hurts(blows).filter((b) => b.t < gone + 0.8 + 0.4)).toEqual([]);
  });
});

describe('what each one is', () => {
  it('an archer keeps away, and still shoots at a player who chases it', () => {
    const at = { x: 0, y: EYE, z: 0 };
    const m = mob('skeleton', 6, 0);
    const blows = fight([m], { seconds: 12, at, player: () => {
      const d = off(m, at); if (d > 1.4) { at.x += ((m.position.x - at.x) / d) * 6 * DT; at.z += ((m.position.z - at.z) / d) * 6 * DT; }
    } });
    expect(blows.filter((b) => b.type === 'projectile').length).toBeGreaterThan(3);
    expect(blows.some((b) => b.type === 'leap'), 'it never hopped away').toBe(true);
  });

  it('an archer whose arrow met a wall walks to where it can see, and holds its fire on the way', () => {
    const m = mob('skeleton', 9, 0, { blindUntil: 100_000 + 2000 });
    const blows = fight([m], { seconds: 3, seen: () => ({ way: { dist: 14, x: 9, z: 4, open: false } }) });
    expect(blows.filter((b) => b.type === 'projectile' && b.t < 1.9)).toEqual([]);
    expect(m.position.z).toBeGreaterThan(1);
  });

  it('a moss brute marks the ground before it slams, and is open for most of a second after', () => {
    const m = mob('moss_brute', 3, 0);
    const blows = fight([m], { seconds: 8 });
    const slam = blows.find((b) => b.type === 'slam');
    expect(slam?.warnMs).toBeGreaterThan(800);
    expect(slam.r).toBeGreaterThan(3);
    expect(KINDS.moss_brute.moves.slam.rest).toBeGreaterThan(800);
  });

  it.each(['moss_brute', 'oreheart'])('a %s back from its charge slams the ground: what tires a move tires no other', (type) => {
    const m = mob(type, 8, 0, { id: 3 });
    const began = {};
    fight([m], { seconds: 12, each: (t) => { if (m.actPhase === 'windup') began[m.act] ??= t; } });
    expect(began.charge, 'SETUP: it charged').toBeLessThan(1);
    expect(began.slam - began.charge).toBeLessThan(KINDS[type].moves.charge.again / 1000);
  });

  it('an ember husk throws fire from where a sword does not reach', () => {
    const m = mob('emberhusk', 9, 0);
    const lob = fight([m], { seconds: 6 }).find((b) => b.type === 'lob');
    expect(lob?.ttlMs).toBeGreaterThan(2000);
    expect(Math.hypot(lob.at[0], lob.at[1]), 'it did not land where the player stood').toBeLessThan(2);
  });
});

describe('walls and heights', () => {
  it('nobody strikes across a height it cannot reach, and nobody notices a player far overhead', () => {
    for (const type of ['zombie', 'skitterling', 'duskhound']) expect(hurts(fight([mob(type, 1.5, 0)], { seconds: 4, at: { x: 0, y: 7, z: 0 } })), type).toEqual([]);
    const m = mob('zombie', 1, 0, { isAggro: false });
    fight([m], { seconds: 1, at: { x: 0, y: 200, z: 0 } });
    expect(m.isAggro).toBe(false);
  });

  it('two steps up is out of a usual monster\'s reach, three is out of a brute\'s, and three down is not', () => {
    // From where the game measures: a body's middle is 0.95 m over its floor and the eye EYE_HEIGHT_M over that.
    const lands = (type, floor) => fight([mob(type, 1.5, 0)], { seconds: 6, at: { x: 0, y: floor + 0.95 + EYE_HEIGHT_M, z: 0 } })
      .some((b) => b.type === 'melee');
    expect([0, 1, 2, -3, -4].map((f) => lands('zombie', f))).toEqual([true, true, false, true, false]);
    expect([2, 3].map((f) => lands('moss_brute', f))).toEqual([true, false]);
  });

  it('nothing throws itself at a player behind a wall', () => {
    const m = mob('duskhound', 7, 0);
    const blows = fight([m], { seconds: 4, seen: () => ({ way: { dist: 30, x: 7, z: 1, open: false } }) });
    expect(blows).toEqual([]);
  });

  it('a body too wide to come close stands off, and still strikes', () => {
    const m = mob('moss_brute', 12, 0, { missionStandoff: 2.6 });
    let near = Infinity;
    const blows = fight([m], { seconds: 14, each: () => { if (m.actPhase !== 'go') near = Math.min(near, off(m)); } });
    expect(blows.length).toBeGreaterThan(1);
    expect(near).toBeGreaterThan(1.8);
  });

  it('a giant that stands off at five metres strikes from there', () => {
    for (const type of ['zombie', 'moss_brute', 'emberhusk']) {
      const m = mob(type, 12, 0, { missionStandoff: 5, missionReach: 5.4 });
      const blows = fight([m], { seconds: 14 });
      expect(blows.filter((b) => b.type === 'melee' || b.type === 'slam').length, type).toBeGreaterThan(1);
    }
  });
});

it('the same tick gives the same answer: two browsers never disagree', () => {
  const run = () => { const mobs = [mob('zombie', 6, 1, { id: 1 }), mob('skeleton', -7, 2, { id: 2 }), mob('spider', 1, 8, { id: 3 })]; const b = fight(mobs, { seconds: 6 }); return JSON.stringify([b, mobs]); };
  expect(run()).toBe(run());
});

it('a decoy is struck where it stands, and when it is gone the monster turns on the player again', () => {
  const lureAt = { x: 5, y: EYE, z: 5 }, until = 100_000 + 3000;
  const m = mob('zombie', 5.5, 2, { id: 1, lureUntil: until, lureAt });
  const blows = fight([m], { seconds: 9 });
  const early = blows.filter((b) => b.t < 2.9), late = blows.filter((b) => b.t > 4);
  expect(early.map((b) => b.prey)).toContain(DECOY);
  expect(early.every((b) => b.prey === DECOY)).toBe(true);
  expect(late.length).toBeGreaterThan(0);
  expect(late.every((b) => b.prey === 0)).toBe(true);
});

describe('a breath in which nobody moves', () => {
  it('keeps who has begun no blow where it stands, and calls off none that is on its way', () => {
    const begins = (more) => {
      const m = mob('zombie', 1.2, 0, more), far = mob('zombie', 6, 0, { id: 'far', ...more }), kinds = [];
      const hits = hurts(fight([m, far], { seconds: 0.3, each: () => kinds.push(m.actPhase) }));
      return { struck: hits.length, began: kinds.includes('windup'), went: off(far) < 5.99 };
    };
    expect(begins({ readyAt: 0 })).toEqual({ struck: 0, began: true, went: true });
    expect(begins({ readyAt: 0, stillUntil: 100_000 + 320 })).toEqual({ struck: 0, began: false, went: false });
    const act = Object.entries(KINDS.zombie.moves).find(([, v]) => v.how === 'swing')[0];
    expect(begins({ act, actPhase: 'windup', actAt: 99_500, windupMs: 600, windupUntil: 100_100, actX: 0, actZ: 0, stillUntil: 100_000 + 320 }).struck).toBeGreaterThan(0);
  });
});
