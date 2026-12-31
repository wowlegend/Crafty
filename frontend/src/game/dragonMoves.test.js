import { describe, expect, it } from 'vitest';
import { createBossCombat } from './bossCombat.js';
import { flyDragon, LANDED_Y } from '../dragon/flight.ts';
import { perfectDodgeTargets } from './perfectDodge.js';
import { barrageMarks, breathLands, CORE_MOVES, CRASH_MS, DRAGON_MOVES, dragonCtx, FALLEN_MS, launchFireball, lavaBurns, roarFalloff, stepDragon, stepFireball, windUp } from './dragonMoves.js';

const T0 = 10000;
const DT = 1 / 30;

/** A dragon and a player on flat ground at 0, both run by the machine and the flight, as the component runs them. */
function fight({ phase = 0, tier = 0, stance = 'sky', at = { x: 0, y: stance === 'sky' ? 12 : LANDED_Y, z: 0 }, player = { x: 0, y: 0, z: 12 }, ...more } = {}) {
  const rec = createBossCombat();
  Object.assign(rec, { stance, stanceUntil: Infinity, yaw: 0 });
  const w = { rec, player, now: T0, at: { ...at, yaw: 0, vy: 0 }, seen: [], alive: true, rolling: false, wall: false, ...more };
  w.step = (ms, move = () => {}) => {
    for (const end = w.now + ms; w.now < end; w.now += DT * 1000) {
      move(w);
      const met = flyDragon(rec, w.at, { prey: player, speed: 5, groundY: 0, now: w.now, dt: DT });
      if (met) w.seen.push({ type: met, now: w.now });
      Object.assign(rec.position, { x: w.at.x, y: w.at.y, z: w.at.z });
      rec.yaw = w.at.yaw;
      rec.airborne = w.at.y > 3;
      const ctx = dragonCtx({ bossTier: tier, phase, player, playerAlive: w.alive, invincible: w.rolling, groundY: 0, damage: 20, wall: w.wall, shrinesLit: w.shrines ?? 0 });
      for (const e of stepDragon(rec, ctx, w.now)) w.seen.push({ ...e, now: w.now });
    }
    return w;
  };
  w.moves = () => w.seen.filter((e) => e.type === 'windup').map((e) => e.move);
  w.hits = (move) => w.seen.filter((e) => e.type === 'strike' && (!move || e.move === move) && e.damage > 0);
  return w;
}
/** Only `name` may start. */
const only = (w, name) => { for (const k of Object.keys(DRAGON_MOVES)) if (k !== name) w.rec.cooldowns[k] = Infinity; return w; };

describe('the fight', () => {
  it('phase one flies, swoops, lands, fights and takes off again', () => {
    const w = fight().step(60000);
    const m = w.moves();
    for (const name of ['fireball', 'swoop', 'takeoff']) expect(m).toContain(name);
    expect(m.indexOf('takeoff')).toBeGreaterThan(m.indexOf('swoop'));
    expect(m.lastIndexOf('fireball')).toBeGreaterThan(m.indexOf('takeoff'));
  });

  it('phase two never leaves the ground', () => {
    const w = fight({ phase: 1, stance: 'ground' });
    w.step(60000, () => { w.player.x = Math.sin(w.now / 3000) * 14; });
    expect(w.moves()).not.toContain('takeoff');
    expect(new Set(w.moves()).size).toBeGreaterThan(2);
  });

  it('a phase breaking is a roar nothing stops, not even its own stagger', () => {
    const w = fight({ phase: 1, stance: 'ground' });
    w.rec.staggerUntil = w.now + 3000; w.rec.enraged = true;
    w.step(200);
    expect(w.rec.move).toBe('rage');
    expect(w.rec.staggerUntil).toBe(0);
  });

  it('one move at a time, and a breath between them', () => {
    const w = fight({ phase: 2, stance: 'ground' }).step(40000);
    const winds = w.seen.filter((e) => e.type === 'windup');
    winds.slice(1).forEach((e, i) => expect(e.now, `${e.move} after ${winds[i].move}`).toBeGreaterThanOrEqual(winds[i].until));
  });

  it('a friend\'s browser starts nothing', () => {
    const rec = createBossCombat();
    const ctx = dragonCtx({ bossTier: 0, phase: 0, player: { x: 0, y: 0, z: 3 }, follows: true, playerAlive: true, invincible: false, groundY: 0, damage: 20 });
    for (let t = T0; t < T0 + 20000; t += 33) expect(stepDragon(rec, ctx, t)).toEqual([]);
  });

  it('a missing trick list throws', () => {
    expect(() => stepDragon(createBossCombat(), { phase: 0 }, T0)).toThrow(TypeError);
  });
});

describe('the swoop', () => {
  const swooping = (more) => { const w = fight(more); w.rec.step = 2; return w; };
  it('hits a player who stands in its lane, once', () => {
    const w = swooping().step(3500);
    expect(w.moves()[0]).toBe('swoop');
    expect(w.hits('swoop')).toHaveLength(1);
  });
  it('misses one who steps out of the lane, and one who rolls through it', () => {
    expect(swooping().step(3500, (w) => { if (w.rec.move === 'swoop') w.player.x = 5; }).hits('swoop')).toHaveLength(0);
    expect(swooping({ rolling: true }).step(3500).hits('swoop')).toHaveLength(0);
  });
  it('is parried when it is upon you, falls out of the sky and stays down for the reward', () => {
    const w = swooping();
    const due = () => w.rec.windupUntil - w.now;
    let parried = 0;
    w.step(6000, () => {
      if (!parried && w.rec.move === 'swoop' && due() < 200) {
        expect(perfectDodgeTargets([{ ...w.rec, health: 100 }], w.player, w.now), 'a perfect dodge reaches it').toHaveLength(1);
        parried = w.now; w.rec.staggerUntil = w.now + 1400; w.rec.windupUntil = 0;
      }
      if (parried && w.now < parried + FALLEN_MS - 100) expect(w.rec.staggerUntil).toBeGreaterThan(w.now);
    });
    expect(w.hits('swoop')).toHaveLength(0);
    expect(w.seen.map((e) => e.type)).toEqual(expect.arrayContaining(['fall', 'landed']));
    expect(w.rec.stance).toBe('ground');
  });
});

describe('on the ground', () => {
  it('bites what is in front of it, and in chains as it is hurt', () => {
    const near = { x: 0, y: 0, z: 3.5 };
    const first = only(fight({ stance: 'ground', player: { ...near } }), 'bite').step(1200);
    expect(first.hits('bite')).toHaveLength(1);
    const later = only(fight({ stance: 'ground', phase: 2, player: { ...near } }), 'bite').step(2300);
    expect(later.hits('bite').length).toBeGreaterThanOrEqual(3);
  });
  it('sweeps its tail at a player behind it and leaves the ground ahead of its jaws alone', () => {
    const w = fight({ stance: 'ground', player: { x: 0, y: 0, z: -4 } }).step(900);
    expect(w.moves()[0]).toBe('tailSweep');
    expect(w.hits('tailSweep')).toHaveLength(1);
    const front = fight({ stance: 'ground', player: { x: 0, y: 0, z: 4 } });
    windUp('tailSweep', front.rec, front.player, front.now + 520, front.now);
    front.step(700);
    expect(front.hits('tailSweep')).toHaveLength(0);
  });
  it('turns slower than a player runs round it', () => {
    const w = only(fight({ stance: 'ground', phase: 1, player: { x: 0, y: 0, z: 4 } }), 'none');
    let a = 0, behind = 0;
    w.step(4000, () => { a += (6 / 4) * DT * 2; w.player.x = w.at.x + Math.sin(a) * 4; w.player.z = w.at.z + Math.cos(a) * 4;
      behind = Math.max(behind, Math.abs(Math.atan2(Math.sin(a - w.at.yaw), Math.cos(a - w.at.yaw)))); });
    expect(behind).toBeGreaterThan(1.8);
  });
  it('breathes fire over a while: it burns who stays in it, not who gets round it', () => {
    const at = { x: 0, y: 0, z: 8 };
    const w = only(fight({ stance: 'ground', phase: 1, player: { ...at } }), 'breath').step(3200);
    expect(w.hits('breath')).toHaveLength(7);
    const round = only(fight({ stance: 'ground', phase: 1, player: { ...at } }), 'breath');
    let a = 0;
    round.step(3200, () => { if (round.rec.strike || round.rec.move) a += (6.5 / 6) * DT; round.player.x = round.at.x + Math.sin(a) * 6; round.player.z = round.at.z + Math.cos(a) * 6; });
    expect(round.hits('breath').length).toBeLessThan(2);
  });
  it('charges a player who keeps away, and a wall in its way stuns it', () => {
    const w = only(fight({ stance: 'ground', phase: 1, player: { x: 0, y: 0, z: 14 } }), 'charge').step(2600);
    expect(w.hits('charge')).toHaveLength(1);
    const stunned = only(fight({ stance: 'ground', phase: 1, player: { x: 0, y: 0, z: 14 }, wall: true }), 'charge').step(1000);
    expect(stunned.seen.some((e) => e.type === 'crash')).toBe(true);
    expect(stunned.rec.staggerUntil - stunned.now).toBeGreaterThan(CRASH_MS - 1100);
    expect(stunned.hits('charge')).toHaveLength(0);
  });
  it('takes to the air at a player it cannot walk to', () => {
    const w = fight({ stance: 'ground', phase: 1, player: { x: 0, y: 6, z: 3 } }).step(12000);
    expect(w.moves()).toEqual(expect.arrayContaining(['takeoff', 'fireball']));
  });
  it('roars at a player who will not leave its side', () => {
    const w = fight({ stance: 'ground', phase: 1, player: { x: 0, y: 0, z: 3 } }).step(9000);
    expect(w.moves()).toContain('roar');
  });
});

describe('the roar', () => {
  const roaring = (y) => {
    const w = only(fight({ stance: 'ground', phase: 1, player: { x: 0, y, z: 4 } }), 'none');
    windUp('roar', w.rec, w.player, w.now + 900, w.now);
    return w.step(1200);
  };
  it('throws back who stands near it, up or down a slope', () => {
    for (const y of [0, 4, -4]) expect(roaring(y).hits('roar'), `${y} m above it`).toHaveLength(1);
  });
  it('does not reach through the rock to a player dug in under it', () => {
    const w = roaring(-12);
    expect(w.hits('roar')).toHaveLength(0);
    expect(w.seen.map((e) => e.type), 'it still roars').toContain('whiff');
  });
});

describe('what the shrines take, and what a return brings', () => {
  const all = (more) => { const w = fight({ phase: 2, stance: 'ground', ...more }); w.rec.stanceUntil = T0 + 12000; return new Set(w.step(50000).moves()); };
  it('three lit shrines leave the core moves', () => {
    const m = all({ shrines: 3 });
    for (const name of m) expect(CORE_MOVES).toContain(name);
    expect(all({})).toEqual(expect.objectContaining({ size: expect.any(Number) }));
    expect([...all({})]).toEqual(expect.arrayContaining(['barrage', 'lava', 'summon']));
  });
  it('a dragon that has returned falls on its mark', () => {
    expect([...all({ tier: 1 })]).toContain('diveBomb');
    expect([...all({ tier: 0 })]).not.toContain('diveBomb');
  });
});

it('the marks', () => {
  expect(roarFalloff(0)).toBe(1);
  expect(roarFalloff(DRAGON_MOVES.roar.radius)).toBeCloseTo(0.4);
  expect(roarFalloff(DRAGON_MOVES.roar.radius + 0.1)).toBe(0);
  const pool = { x: 0, y: 0, z: 0 };
  expect(lavaBurns(pool, { x: 1, y: 1.3, z: 1 })).toBe(true); // a jump does not clear it
  expect(lavaBurns(pool, { x: 1, y: 4, z: 1 })).toBe(false);
  const rain = barrageMarks({ x: 5, y: 0, z: 5 });
  expect(rain).toEqual(barrageMarks({ x: 5, y: 0, z: 5 })); // every browser told of it sees the same rain
  expect(rain[0]).toMatchObject({ x: 5, z: 5 });
  const falls = [...new Set(rain.map((m) => m.afterMs))]; // each burst lights the ground: never more than three a second (game/flashes.ts)
  for (const from of falls) expect(falls.filter((t) => t >= from && t < from + 1000).length).toBeLessThanOrEqual(3);
  expect(breathLands({ position: { x: 0, y: 0.8, z: 0 }, yaw: 0 }, { x: 0, y: 0, z: 12 })).toBe(true);
  expect(breathLands({ position: { x: 0, y: 0.8, z: 0 }, yaw: 0 }, { x: 8, y: 0, z: 8 })).toBe(false);
});

it('a fireball bursts on old stone in its way, however long the frame, and on its mark where none is', () => {
  const stone = (a, b) => (a.z > 5 && b.z <= 5 ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * ((a.z - 5) / (a.z - b.z)) : null);
  for (const dt of [1 / 60, 1 / 5]) {
    const player = { x: 0, y: 0, z: 0 }, ends = [undefined, stone].map((wall) => {
      const f = launchFireball({ x: 0, y: 10, z: 12 }, player);
      let is = 'flying';
      for (let i = 0; i < 300 && is === 'flying'; i++) is = stepFireball(f, dt, player, wall);
      return [is, Math.abs(Math.round(f.z * 100) / 100)];
    });
    expect(ends).toEqual([['hit', 0], ['miss', 5]]);
  }
});
