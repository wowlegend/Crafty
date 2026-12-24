import { describe, it, expect } from 'vitest';
import { BLOWS, HEARTS, MAX_ROUNDS, answer, ask, begin, fight, isDuel, leave, outside, strike, timeUp } from './duel.js';

const p = (id, x, more = {}) => ({ id, x, y: 40, z: 0, alive: true, ...more });
const two = [p(0, 0), p(1, 4)];
const start = (who = two) => fight(begin({ in: who.map((q) => q.id) }, who));
const hits = (d, n, from, to, k = 'light') => { let v = d; for (let i = 0; i < n; i++) v = strike(v, from, to, k, 1000); return v; };

describe('a friendly battle', () => {
  it('starts only once a friend has said yes', () => {
    expect(ask(two[0], [])).toBe(null);
    const asked = ask(two[0], [two[1]]);
    expect(asked).toMatchObject({ phase: 'ask', in: [0], asked: [1] });
    expect(answer(asked, 1, false, two)).toBe(null);
    expect(answer(asked, 7, true, two)).toBe(asked); // nobody asked them
    expect(answer(asked, 1, true, two)).toMatchObject({ phase: 'count', in: [0, 1], at: [2, 40, 0], hearts: { 0: HEARTS, 1: HEARTS } });
  });

  it('waits for every friend it asked, and is fought by those who came', () => {
    const three = [...two, p(2, 2)];
    let d = answer(ask(three[0], three.slice(1)), 1, true, three);
    expect(d.phase).toBe('ask');
    d = answer(d, 2, false, three);
    expect(d).toMatchObject({ phase: 'count', in: [0, 1] });
  });

  it('takes the same from anyone, and nothing from one who dodges, is out of reach or is hit too soon', () => {
    const d = start();
    expect(strike(d, two[0], two[1], 'heavy', 1000).hearts[1]).toBe(HEARTS - BLOWS.heavy);
    expect(strike(d, two[0], { ...two[1], dodging: true }, 'heavy', 1000)).toBe(d);
    expect(strike(d, two[0], p(1, 12), 'light', 1000)).toBe(d);
    expect(strike(d, two[0], two[1], 'light', 20)).toBe(d);
    expect(strike(d, two[0], two[1], 'constructor', 1000)).toBe(d);
    expect(strike(d, two[0], p(9, 1), 'light', 1000)).toBe(d); // a friend who is only watching
    expect(strike(begin({ in: [0, 1] }, two), two[0], two[1], 'light', 1000).hearts[1]).toBe(HEARTS); // the count is not the fight
  });

  it('a guard raised toward them keeps out most of a light blow, a fresh one all of any, and neither from behind', () => {
    const d = start(), toward = Math.PI / 2, away = -Math.PI / 2; // the one struck stands at x 4 and looks along -x, as a camera does
    const left = (kind, guard, yaw = toward) => { const n = strike(d, two[0], { ...two[1], guard, yaw }, kind, 1000); return [HEARTS - n.hearts[1], n.hit.a]; };
    expect(left('light', 1)).toEqual([BLOWS.light / 4, 'guard']);
    expect(left('heavy', 1)).toEqual([BLOWS.heavy, undefined]);
    expect(left('spell', 1)).toEqual([BLOWS.spell, undefined]);
    expect(['light', 'finisher', 'heavy', 'spell'].map((k) => left(k, 2))).toEqual(Array(4).fill([0, 'parry']));
    expect(left('light', 2, away)).toEqual([BLOWS.light, undefined]);
    expect(isDuel(strike(d, two[0], { ...two[1], guard: 2, yaw: toward }, 'light', 1000))).toBe(true);
  });

  it('is won by the first to win two rounds, each from full hearts', () => {
    let d = hits(start(), 12, two[0], two[1]);
    expect(d).toMatchObject({ phase: 'count', n: 2, won: 0, wins: { 0: 1, 1: 0 }, hearts: { 0: HEARTS, 1: HEARTS } });
    d = hits(fight(d), 12, two[1], two[0]);
    expect(d.wins).toEqual({ 0: 1, 1: 1 });
    d = hits(fight(d), 12, two[1], two[0]);
    expect(d).toMatchObject({ phase: 'over', won: 1 });
  });

  it('outside the ring the hearts run out; when time is up the most hearts win, and level hearts nobody', () => {
    const d = outside(start(), [two[0], p(1, 40)], 1);
    expect(d.hearts[1]).toBeLessThan(HEARTS);
    expect(timeUp(d)).toMatchObject({ won: 0, wins: { 0: 1, 1: 0 } });
    expect(timeUp(start())).toMatchObject({ won: null, n: 2, wins: { 0: 0, 1: 0 } });
  });

  it('on the ship her deck is the ring, wherever she sails with them', () => {
    const far = (more) => two.map((q) => ({ ...q, x: q.x + 500, ...more }));
    const d = fight(begin({ in: [0, 1] }, two.map((q) => ({ ...q, aboard: true }))));
    expect(outside(d, far({ aboard: true }), 1)).toBe(d);
    expect(strike(d, ...far({}), 'light', 1000).hearts[1]).toBeLessThan(HEARTS);
    expect(outside(d, far({ aboard: false }), 1).hearts[0]).toBeLessThan(HEARTS);
    expect(outside(fight(begin({ in: [0, 1] }, [{ ...two[0], aboard: true }, two[1]])), far({ aboard: true }), 1).hearts[0], 'one on the quay: a ring there').toBeLessThan(HEARTS);
  });

  it('one who goes leaves the battle to the other', () => {
    expect(leave(start(), 1)).toMatchObject({ phase: 'over', won: 0 });
    expect(leave(ask(two[0], [two[1]]), 0)).toBe(null);
    const three = [...two, p(2, 2)];
    expect(leave(start(three), 1)).toMatchObject({ phase: 'fight', in: [0, 2] });
    // One is down when another goes: the round is over, not a wait for the clock.
    expect(leave(hits(start(three), 12, two[0], three[2]), 1)).toMatchObject({ phase: 'count', in: [0, 2], won: 0 });
  });

  it('two who only stand about are sent home', () => {
    let d = start(), rounds = 0;
    while (d.phase !== 'over' && rounds < 50) { d = timeUp(d); rounds += 1; if (d.phase === 'count') d = fight(d); }
    expect([rounds, d.won]).toEqual([MAX_ROUNDS, null]);
  });

  it('only a battle\'s own record is taken for one', () => {
    for (const d of [null, ask(two[0], [two[1]]), begin({ in: [0, 1] }, two), start(), hits(start(), 3, two[0], two[1]), leave(start(), 1)]) expect(isDuel(JSON.parse(JSON.stringify(d)))).toBe(true);
    for (const d of [{}, { phase: 'ask' }, { phase: 'fight' }, { ...start(), at: 'here' }, { ...start(), hearts: null }, { ...start(), in: [0, 'x'] }, { ...start(), hit: { by: 1 } }, 7, [1]]) expect(isDuel(d), JSON.stringify(d)).toBe(false);
  });
});
