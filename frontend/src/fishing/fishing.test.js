import { describe, it, expect } from 'vitest';
import { FISH, livesHere, shares, takeBait } from './fish.js';
import { writeCatch, liveBook } from './book.js';
import { castSpot } from './castSpot.js';
import { cast, pressLine, stepLine, CAST } from './line.js';
import { makeTheirRod, runRod, tellCast, tellCatch } from './rodTold.ts';

const dice = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
const SHORE = { depth: 2, fresh: false, night: false, storm: false };
const DEEP = { depth: 16, fresh: false, night: false, storm: false };

/** Play a cast: `hold(c)` is the player's hand. Returns { end, t }. */
function play(prey, dist, roll, hold, hz = 60, react = 0.35) {
  const c = cast(dist, prey, roll);
  let t = 0;
  while (c.phase !== 'done' && t < 120) {
    if (c.phase === 'bite' && c.t > react) pressLine(c, roll);
    stepLine(c, c.phase === 'fight' && hold(c), 1 / hz, roll);
    t += 1 / hz;
  }
  return { end: c.end, t };
}
const wise = (c) => !c.running || c.tension < 0.35;

describe('the water', () => {
  it('holds something at every shore, hour and weather, and its shares sum to one', () => {
    for (const depth of [1, 5, 12]) for (const night of [false, true]) for (const storm of [false, true]) for (const fresh of [false, true]) {
      const s = shares({ depth, night, storm, fresh });
      expect(s.length).toBeGreaterThan(2);
      expect(s.reduce((a, [, p]) => a + p, 0)).toBeCloseTo(1, 9);
      for (const [f] of s) expect(livesHere(f, { depth, night, storm, fresh })).toBe(true);
    }
  });
  it('gives up rarer fish from the deep than from a beach', () => {
    const rare = (w) => shares(w).filter(([f]) => !['common', 'uncommon'].includes(f.rarity)).reduce((a, [, p]) => a + p, 0);
    expect(rare(DEEP)).toBeGreaterThan(1.8 * rare(SHORE));
    expect(shares(SHORE).some(([f]) => f.id === 'oldbarnacle')).toBe(false);
  });
  it('every fish comes up somewhere, at a size its kind grows to', () => {
    const roll = dice(7), seen = new Set();
    for (let i = 0; i < 20000; i++) {
      const c = takeBait({ depth: 16, fresh: i % 2 === 0, night: i % 3 === 0, storm: i % 5 === 0 }, roll);
      seen.add(c.id);
      if (c.fish) { expect(c.cm).toBeGreaterThanOrEqual(c.fish.cm[0]); expect(c.cm).toBeLessThanOrEqual(c.fish.cm[1]); }
    }
    for (const f of FISH) expect(seen.has(f.id), f.id).toBe(true);
  });
});

describe('a cast', () => {
  it('played with any sense, every fish can be landed, and none takes all day', () => {
    for (const fish of FISH) {
      let won = 0, longest = 0;
      for (let s = 1; s <= 40; s++) {
        const r = play({ fish }, 12, dice(s * 97), wise);
        if (r.end === 'caught') won += 1;
        longest = Math.max(longest, r.t);
      }
      expect(won, fish.id).toBeGreaterThan(36);
      expect(longest, fish.id).toBeLessThan(45);
    }
  });
  it('holding on whatever happens lands the small ones and loses the great ones', () => {
    const luck = (id) => {
      let won = 0;
      for (let s = 1; s <= 60; s++) if (play({ fish: FISH.find((f) => f.id === id) }, 12, dice(s * 31), () => true).end === 'caught') won += 1;
      return won / 60;
    };
    expect(luck('pebbledab')).toBeGreaterThan(0.6);
    expect(luck('oldbarnacle')).toBeLessThan(0.1);
  });
  it('is the same fight on a slow machine', () => {
    const fish = FISH.find((f) => f.id === 'thunderfin');
    let slow = 0;
    for (let s = 1; s <= 40; s++) if (play({ fish }, 12, dice(s * 53), wise, 10).end === 'caught') slow += 1;
    expect(slow).toBeGreaterThan(34);
  });
  it('a missed bite comes back once, and then is gone', () => {
    const c = cast(10, { fish: FISH[0] }, dice(3));
    const said = [];
    for (let i = 0; i < 60 * 30 && c.phase !== 'done'; i++) { const e = stepLine(c, false, 1 / 60, dice(5)); if (e) said.push(e); }
    expect(said.filter((e) => e === 'bite')).toHaveLength(2);
    expect(c.end).toBe('away');
  });
  it('an early press reels it in', () => {
    const c = cast(10, { fish: FISH[0] }, dice(3));
    stepLine(c, false, c.eta + 0.01, dice(5));
    expect(pressLine(c, dice(1))).toBe('in');
    expect(c.phase).toBe('done');
    expect(CAST.biteS).toBeGreaterThan(0.8);
  });
});

describe('the book', () => {
  it('counts, keeps the best and says what is new', () => {
    let r = writeCatch({}, { id: 'rosefin', cm: 30 });
    expect(r).toEqual({ book: { rosefin: { n: 1, best: 30 } }, first: true, record: false });
    r = writeCatch(r.book, { id: 'rosefin', cm: 44 });
    expect(r).toEqual({ book: { rosefin: { n: 2, best: 44 } }, first: false, record: true });
    expect(writeCatch(r.book, { id: 'rosefin', cm: 20 }).record).toBe(false);
  });
  it('a hand-edited save gives a book that is one', () => {
    expect(liveBook(null)).toEqual({});
    expect(liveBook({ rosefin: { n: '3', best: 'x' }, '__proto__ x': { n: 1 }, coppertail: { n: -2 }, skipjay: 7 })).toEqual({ rosefin: { n: 3, best: 0 } });
  });
});

describe('where a cast lands', () => {
  const eye = { x: 0, y: 33, z: 0 };
  const down = (deg) => ({ x: 0, y: -Math.sin((deg * Math.PI) / 180), z: -Math.cos((deg * Math.PI) / 180) });
  const sea = (from) => (x, z) => (-z >= from ? { depth: 5, fresh: false } : null);
  it('where the eye rests on the water, or on the nearest water there is that way', () => {
    expect(castSpot(eye, down(25), sea(2)).dist).toBeCloseTo(4.8 / Math.tan((25 * Math.PI) / 180), 3);
    expect(castSpot(eye, down(60), sea(9)).dist).toBeGreaterThan(9);
    expect(castSpot(eye, down(-5), sea(9))).not.toBeNull();
  });
  it('nowhere on land, from too high, or through a hill', () => {
    expect(castSpot(eye, down(20), () => null)).toBeNull();
    expect(castSpot({ ...eye, y: 60 }, down(70), sea(2))).toBeNull();
    expect(castSpot(eye, down(25), sea(2), () => false)).toBeNull();
  });
});

describe('a friend at the water', () => {
  /** One cast on its own page, told ten times a second, and as a friend's page has it. */
  it('has the same float, fish and serpent on it here as there, from the cast to the catch', () => {
    const roll = dice(12), prey = { id: 'sunscale', cm: 64, fish: FISH.find((f) => f.id === 'sunscale') }, from = { x: 100, z: 50, dx: 0.6, dz: -0.8 };
    const c = cast(11, prey, roll), r = makeTheirRod(), phases = [], off = [];
    let told = null, last = '';
    for (let i = 0; i < 60 * 60 && c.phase !== 'done'; i++) {
      if (c.phase === 'bite' && c.t > 0.3) pressLine(c, roll);
      stepLine(c, c.phase === 'fight' && !c.running && c.tension < 0.6, 1 / 60, roll);
      if (c.phase === 'done') break;
      if (i % 6 === 0) { const w = tellCast(c, from); if (String(w) !== last) { last = String(w); told = JSON.parse(JSON.stringify(w)); } }
      runRod(r, told, from, 1 / 60);
      if (r.cast.phase !== phases.at(-1)) phases.push(r.cast.phase);
      if (r.cast.phase === c.phase) off.push(Math.abs(r.cast.dist - c.dist));
    }
    expect(c.end).toBe('caught');
    expect(phases).toEqual(expect.arrayContaining(['out', 'wait', 'bite', 'fight', 'land']));
    expect(Math.max(...off), 'metres the float is out by').toBeLessThan(1);
    expect(r.cast.prey).toMatchObject({ id: 'sunscale', cm: 64 });
    runRod(r, tellCatch(prey), from, 1 / 60);
    expect([r.cast, r.card]).toEqual([null, { id: 'sunscale', cm: 64 }]);
    runRod(r, null, from, 1 / 60);
    expect(r.card).toBe(null);
  });
  it('draws no line to the other end of the world, and a catch it does not know is none', () => {
    const r = makeTheirRod(), from = { x: 100, z: 50, dx: 1, dz: 0 };
    runRod(r, tellCast(cast(9, { id: 'rosefin', cm: 30, fish: FISH[6] }, dice(2)), from), { x: 0, z: 0 }, 0.1);
    expect(r.cast).toBe(null);
    runRod(r, [5, 99, 30], from, 0.1);
    expect(r.card).toBe(null);
  });
});
