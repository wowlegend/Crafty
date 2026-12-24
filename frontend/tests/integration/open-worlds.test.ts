import { describe, expect, it } from 'vitest';
import { A_HOUSE, A_HOUSE_IN_ALL, AGENTS_A_WORLD, AWAKE_MS, count, DAY_USD, FILLED, MOST_AGENTS, MOST_WORLDS, pick, SEATS, spent, takesAgent, type Known, type Purse } from '../../cloud/budget.ts';
import { makeRules, type Placed } from '../../src/open/rules.ts';
import { surfaceBlockAt } from '../../src/world/climate.ts';
import { isCommon } from '../../src/world/common.ts';

const HOUR = 3_600_000;
const T = Date.UTC(2026, 11, 24, 12);
const worlds = (...people: number[]) => new Map<string, Known>(people.map((n, i) => [`open-${i + 1}`, { people: n, at: T }]));

describe('where a newcomer goes', () => {
  it('is the fullest world with room, then one asleep, then a new one, and nowhere when the house is full', () => {
    expect(pick(worlds(3, 9, FILLED), T)).toBe('open-2');
    expect(pick(worlds(FILLED, 0), T)).toBe('open-2');
    expect(pick(worlds(FILLED), T)).toBe('open-2');
    expect(pick(worlds(...Array.from({ length: MOST_WORLDS }, () => FILLED)), T)).toBeNull();
  });
  it('is not kept from a world that went silent with people in it', () => {
    expect(pick(worlds(FILLED), T + AWAKE_MS * 3)).toBe('open-1');
  });
});

describe('where somebody goes who was here before', () => {
  it('is their own world while it has a seat, asleep or awake, and else where a newcomer goes', () => {
    const w = worlds(9, SEATS - 1, 0, SEATS);
    expect(['open-2', 'open-3', 'open-4', 'open-99'].map((wants) => pick(w, T, { wants }))).toEqual(['open-2', 'open-3', 'open-1', 'open-1']);
    const full = worlds(...Array.from({ length: MOST_WORLDS }, () => 1), 0);
    expect(pick(full, T, { wants: `open-${MOST_WORLDS + 1}` })).toBe('open-1');
  });
  it('is another when their address has its places there, and none when it has them everywhere', () => {
    const w = (...of: number[]) => new Map<string, Known>(of.map((n, i) => [`open-${i + 1}`, { people: 9, at: T, houses: { h: n } }]));
    expect([pick(w(A_HOUSE, 1), T, { house: 'h', wants: 'open-1' }), pick(w(A_HOUSE, A_HOUSE_IN_ALL - A_HOUSE, 0), T, { house: 'h' }), pick(w(A_HOUSE, A_HOUSE, 0), T, { house: 'other' })]).toEqual(['open-2', null, 'open-1']);
  });
});

describe('where an agent goes', () => {
  const with_ = (...of: [people: number, agents: number][]) => new Map<string, Known>(of.map(([people, agents], i) => [`open-${i + 1}`, { people, agents, at: T }]));
  it('is to people who have a place for one more, and else to a world of its own', () => {
    const w = with_([9, AGENTS_A_WORLD], [3, 1], [2, 2]);
    expect([pick(w, T, { agent: true }), pick(with_([9, AGENTS_A_WORLD], [0, 0]), T, { agent: true })]).toEqual(['open-2', 'open-2']);
  });
  it('is nowhere when there are sixty', () => {
    const w = with_(...Array.from({ length: MOST_AGENTS / AGENTS_A_WORLD }, (): [number, number] => [7, AGENTS_A_WORLD]), [1, 0]);
    expect([pick(w, T, { agent: true }), pick(w, T), takesAgent(w, 'open-11', T)]).toEqual([null, 'open-1', false]);
  });
});

describe('what a day may cost', () => {
  const purses = Object.keys(DAY_USD) as Purse[];
  it('ends for each purse by itself, and begins again the next day', () => {
    for (const p of purses) {
      const near = count(undefined, p, DAY_USD[p] * 0.99, T), over = count(near, p, DAY_USD[p] * 0.02, T);
      expect([spent(near, p, T), spent(over, p, T), spent(over, p, T + 86_400_000), purses.some((o) => o !== p && spent(over, o, T))], p).toEqual([false, true, false, false]);
    }
  });
  it('is eight dollars at most', () => { expect(purses.reduce((n, p) => n + DAY_USD[p], 0)).toBeLessThanOrEqual(8); });
});

describe('what strangers may do to a world', () => {
  const at = (x: number, z = 100) => `${x}_40_${z}`;
  /** A hut of ann's: four by four, its south-east corner at (99, 99). */
  const hut = Array.from({ length: 16 }, (_, i): [string, number, string] => [at(96 + (i % 4), 96 + (i >> 2)), 3, 'ann']);
  const rules = makeRules(hut, [[at(99, 99), 'ann']]);
  it('leaves what another built alone, and the ground next to it', () => {
    expect([rules.mayDig('bob', at(99, 99), 0, 3), rules.mayDig('bob', at(102, 99), 3, 0), rules.mayDig('bob', at(103, 99), 3, 0), rules.mayDig('ann', at(99, 99), 0, 3)]).toEqual([false, false, true, true]);
  });
  it('keeps a small house from its first block, on any ground, for who came a minute ago', () => {
    const r = makeRules([], []);
    // Nine metres by nine, over the corner of four plots: each block is safe as soon as it stands, the ground round it once it is a house.
    for (let i = 0; i < 81; i++) {
      const k = at(196 + (i % 9), 196 + Math.floor(i / 9));
      expect(r.mayDig('kid', k, 3, 0)).toBe(true);
      r.dug('kid', [[k, 3]]);
      expect(r.mayDig('bob', k, 0, 3)).toBe(false);
    }
    expect([r.mayDig('bob', at(194, 200), 3, 0), r.mayDig('bob', at(200, 207), 3, 0), r.mayDig('bob', at(200, 208), 3, 0)]).toEqual([false, false, true]);
    // What they build past their plots, a block or a heap, is anybody's to clear; a chest is its owner's anywhere.
    const far = (x: number, y = 40) => { r.dug('kid', [[`${x}_${y}_100`, 3]]); return `${x}_${y}_100`; };
    for (let i = 0; i < 24; i++) far(400 + (i % 8), 40 + (i >> 3));
    const lone = far(600), chest = far(700);
    r.mayOpen('kid', chest);
    expect([r.mayDig('bob', at(400), 0, 3), r.mayDig('bob', lone, 0, 3), r.mayDig('bob', chest, 0, 3)]).toEqual([true, true, false]);
  });
  it('keeps a child\'s first house whole, twenty metres each way, wherever it lies; and what the keeper of the site strikes goes', () => {
    for (const at0 of [200, 203, 207]) {
      let now = 0;
      const r = makeRules([], [], () => now += 200), cells: string[] = [];
      for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) cells.push(`${at0 + x}_40_${at0 + z}`);
      for (let y = 41; y < 44; y++) for (let i = 0; i < 19; i++) cells.push(`${at0 + i}_${y}_${at0}`, `${at0 + 19}_${y}_${at0 + i}`, `${at0 + 1 + i}_${y}_${at0 + 19}`, `${at0}_${y}_${at0 + 1 + i}`);
      for (const k of cells) { expect(r.mayDig('kid', k, 3, undefined)).toBe(true); r.dug('kid', [[k, 3]]); }
      expect(cells.filter((k) => r.mayDig('bob', k, 0, 3) || !r.keeps('kid', k))).toEqual([]);
      expect(r.round(cells[0], 4).length).toBeGreaterThan(20);
    }
  });
  it('gives a newcomer sixteen plots in one place and no more, and a house back whole from a world that slept', () => {
    let now = 0;
    const land = surfaceBlockAt(300, 300).surfaceY + 3, cell = (px: number, pz: number, i: number) => `${300 + px * 8 + (i % 4)}_${land + (i >> 2)}_${300 + pz * 8}`;
    const lay = (r: ReturnType<typeof makeRules>, who: string, px: number, pz: number, n: number) => { const c = Array.from({ length: n }, (_, i) => cell(px, pz, i)); r.dug(who, c.map((k) => [k, 3])); return c; };
    const eve = makeRules([], [], () => now);
    for (let i = 0; i < 16; i++) lay(eve, 'eve', i % 4, i >> 2, 1);
    let far = 0;
    for (let i = 0; i < 16; i++) if (eve.keeps('eve', lay(eve, 'eve', 20 + i * 3, 0, 12)[0])) far += 1;
    expect(far).toBeLessThanOrEqual(1);
    const kid = makeRules([], [], () => now), all: string[] = [];
    for (let i = 0; i < 9; i++) all.push(...lay(kid, 'kid', i % 3, i >> 2, 13));
    const hut = lay(kid, 'kid', 30, 0, 70), held = all.filter((k) => kid.keeps('kid', k)).length;
    const woke = makeRules([...all, ...hut].map((k): Placed => [k, 3, 'kid']), [], () => now, { book: JSON.parse(JSON.stringify(kid.book())) });
    expect([held, all.filter((k) => woke.keeps('kid', k)).length]).toEqual([all.length, all.length]);
    // Nor does a heap beyond what somebody may hold take a house's place, though they are no newcomer.
    const old = makeRules([], [], () => now);
    old.came('old', 10 * 3_600_000);
    const houses: string[] = [];
    for (let i = 0; i < 24; i++) houses.push(...lay(old, 'old', i * 2, 40, 13));
    const heap = lay(old, 'old', 60, 40, 60), again = makeRules([...houses, ...heap].map((k): Placed => [k, 3, 'old']), [], () => now, { book: JSON.parse(JSON.stringify(old.book())) });
    expect(houses.filter((k) => again.keeps('old', k)).length).toBe(houses.filter((k) => old.keeps('old', k)).length);
  });

  it('lets nobody wall the village in, or anybody out of it: not one who has built for an hour, not five new names, not a hundred', () => {
    for (const names of [1, 5, 100]) {
      let now = 0, asks = 0;
      const r = makeRules([], [], () => now), cell = (x: number, z: number) => `${x}_90_${z}`;
      r.mayDig('eve0', cell(900, 900), 3, undefined);
      if (names === 1) now = 3_600_001;
      // Three thick, right round and as near as it may stand, each name building a stretch of it.
      const ring: [number, number][] = [];
      for (let x = -48; x <= 48; x++) for (let z = -48; z <= 48; z++) if (Math.hypot(x, z) < 47 && !isCommon(x, z)) ring.push([x, z]);
      ring.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
      ring.forEach(([x, z], i) => { now += 200; const who = `eve${Math.floor((i * names) / ring.length)}`; if (r.mayDig(who, cell(x, z), 3, undefined)) r.dug(who, [[cell(x, z), 3]]); });
      const shut = (x: number, z: number) => r.whose(cell(x, z)) !== '' && !r.mayDig(`kid${asks += 1}`, cell(x, z), 0, 3);
      if (names > 5) expect(ring.filter(([x, z]) => shut(x, z)).length / ring.length, 'SETUP: they hold the ring').toBeGreaterThan(0.8);
      const seen = new Set(['0_0']), walk: [number, number][] = [[0, 0]];
      let out = false;
      for (const [x, z] of walk) {
        if (Math.hypot(x, z) > 50) { out = true; break; }
        for (const [i, j] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) if (!seen.has(`${i}_${j}`)) { seen.add(`${i}_${j}`); if (!shut(i, j)) walk.push([i, j]); }
      }
      expect(out, `${names} build`).toBe(true);
    }
  });
  it('digs no pit where people run out of the village, and there leaves houses and trees to be put up and cut', () => {
    const r = makeRules([], []), [x, z] = [36, 36], top = surfaceBlockAt(x, z).surfaceY, on = (y: number) => `${x}_${y}_${z}`;
    expect([r.mayDig('eve', on(top), 0, undefined), r.mayDig('eve', on(top), 3, undefined), r.mayDig('kid', on(top + 1), 3, undefined), r.mayDig('kid', on(top + 2), 0, undefined)]).toEqual([false, false, true, true]);
    expect([r.mayDig('eve', `0_${top}_150`, 0, undefined), r.mayDig('eve', '150_90_-3', 3, undefined), r.mayDig('eve', '150_40_30', 0, undefined)], 'nor on the ways').toEqual([false, false, true]);
  });
  it('brings nobody back into a wall, a closed room or a pit of another\'s, and everybody back to their own house', () => {
    const r = makeRules([], []), put = (who: string, cells: [number, number, number][], v = 3) => r.dug(who, cells.map(([x, y, z]) => [`${x}_${y}_${z}`, v]));
    const may = (who: string, x: number) => r.mayStand(who, x + 0.5, 41, 100.5);
    put('ann', Array.from({ length: 16 }, (_, i) => [200 + (i % 4), 40, 100 + (i >> 2)]));
    put('bob', [[206, 41, 100]]);
    put('eve', [[305, 44, 100]]);
    put('eve', [[401, 40, 100]], 0);
    expect([may('ann', 201), may('bob', 201), may('kid', 300), may('eve', 300), may('kid', 401), may('kid', 500)]).toEqual([true, false, false, true, false, true]);
  });
  it('lets nobody shut the land round the village, with a block here and there or with heaps', () => {
    for (const heap of [1, 12]) {
      let now = 0, asks = 0;
      const r = makeRules([], [], () => now), spots: [number, number][] = [];
      for (let x = -280; x <= 280; x += heap > 1 ? 14 : 7) for (let z = -280; z <= 280; z += heap > 1 ? 14 : 7) if (Math.hypot(x, z) > 50 && !isCommon(x, z)) spots.push([x, z]);
      const shut = (R: number) => { let n = 0, of = 0; for (let x = -R; x <= R; x += 5) for (let z = -R; z <= R; z += 5) if (!isCommon(x, z) && Math.hypot(x, z) <= R) { of += 1; if (!r.mayDig(`new${asks += 1}`, `${x}_90_${z}`, 3, 0)) n += 1; } return n / of; };
      const grab = () => { for (const [x, z] of spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))) for (let i = 0; i < heap; i++) { now += 200; const k = `${x}_${90 + i}_${z}`; if (!r.whose(k) && r.mayDig('eve', k, 3, 0)) r.dug('eve', [[k, 3]]); } };
      grab();
      expect(shut(100), 'of the land within 100 m in her first hour').toBeLessThan(0.05);
      now += 3_600_000;
      grab();
      expect(shut(100), 'and ever').toBeLessThan(0.15);
    }
  });
  it('lets a hand change so many cells at once and no more, and gives them back with time', () => {
    let now = 0;
    const r = makeRules([], [], () => now), dig = (n: number) => Array.from({ length: n }, (_, i) => r.mayDig('eve', at(200 + i), 3, 0)).filter(Boolean).length;
    expect(dig(1000)).toBe(600);
    now = 10_000;
    expect(dig(1000)).toBe(50);
  });
  it('gives a chest to whoever put it there, twenty a player, and the cell to the next', () => {
    const r = makeRules([], []);
    for (let i = 0; i < 30; i++) r.dug('ann', [[at(300 + i), 3]]);
    expect([r.mayOpen('ann', at(299)), Array.from({ length: 30 }, (_, i) => r.mayOpen('ann', at(300 + i))).filter(Boolean).length]).toEqual([false, 20]);
    r.dug('ann', [[at(300), 0]]);
    r.dug('bob', [[at(300), 3]]);
    expect([r.mayOpen('ann', at(300)), r.mayOpen('bob', at(300))]).toEqual([false, true]);
  });
  it('lets nobody build in the village, or open another\'s chest', () => {
    expect([rules.mayDig('bob', at(10, 10), 3, 0), rules.mayOpen('bob', at(99, 99)), rules.mayOpen('ann', at(99, 99))]).toEqual([false, false, true]);
  });
});

describe('the room in a world', () => {
  /** A world that sleeps and wakes: what outlives that is what cloud/world.ts keeps. `who` build new cells for as long as they may. */
  function world() {
    const blocks = new Map<string, number>(), did = new Map<string, number>();
    let now = 0, day = 0, rules = makeRules([], [], () => now, { today: () => day });
    const w = {
      get rules() { return rules; },
      size: () => blocks.size,
      put(whose: string, k: string, v = 3) { const ok = rules.mayDig(whose, k, v, blocks.get(k)); if (ok) { blocks.set(k, v); rules.dug(whose, [[k, v]]); } return ok; },
      /** How many of `most` new cells they may build in an hour, each on ground of their own. */
      builds(whose: string, most: number) {
        if (!did.has(whose)) did.set(whose, did.size * 1e6);
        const from = did.get(whose)!;
        let n = from;
        for (let i = 0; i < most; i++) { now += HOUR / most; if (!w.put(whose, `${400 + (n % 40)}_${90 + Math.floor(n % 1e6 / 1600)}_${400 + Math.floor(n / 1e6) * 60 + Math.floor(n % 1600 / 40)}`)) break; n += 1; }
        did.set(whose, n);
        return n - from;
      },
      waits(ms: number) { now += ms; },
      sleeps() { w.tidy(); const book = JSON.parse(JSON.stringify(rules.book())), cells = [...blocks].map(([k, v]): Placed => [k, v, rules.whose(k)]); now = 0; rules = makeRules(cells, [], () => now, { book, today: () => day }); },
      tidy() { for (const k of rules.tidy()) blocks.delete(k); },
      nextDay() { day += 1; w.sleeps(); },
    };
    return w;
  }
  it('is not one household\'s to take in a day, whatever names it comes by and however often the world sleeps meanwhile, nor in many days', () => {
    const w = world();
    let last = 0;
    for (let d = 0; d < 12; d++) {
      for (let i = 0; i < 4; i++) { w.rules.came(`eve${d}_${i}`, 0, 'eves'); w.builds(`eve${d}_${i}`, 2000); if (d < 2) w.sleeps(); }
      expect(w.size() - last).toBeLessThanOrEqual((60_000 - last) / 10 + 1);
      last = w.size();
      w.nextDay();
    }
    expect(last, 'SETUP: they took what they could').toBeGreaterThan(40_000);
    w.rules.came('kid', 0, 'elsewhere');
    expect(w.builds('kid', 200)).toBe(200);
  });
  it('is enough for a child who builds for an hour a day all month, and for four of one home', () => {
    for (const [kids, each] of [[1, 500], [4, 250]]) {
      const w = world();
      for (let d = 0; d < 30; d++) { for (let i = 0; i < kids; i++) { w.rules.came(`kid${i}`, d * HOUR, 'home'); expect(w.builds(`kid${i}`, each), `day ${d}`).toBe(each); w.rules.left(`kid${i}`); } w.nextDay(); }
    }
  });
  it('comes back where somebody\'s wall was cleared away, and whoever cleared it has it to build with; a hole in the ground stays', () => {
    const w = world(), hole = `380_${surfaceBlockAt(380, 380).surfaceY}_380`;
    w.builds('eve', 1500);
    const hers = w.rules.of('eve').filter((k) => { w.waits(1000); return !w.put('ann', k, 0); });
    expect(hers.length, 'SETUP: ann clears what is past her plots').toBeLessThan(1400);
    w.sleeps();
    for (const k of hers) { w.waits(1000); w.put('eve', k, 0); }
    w.put('ann', hole, 0);
    w.tidy();
    expect([w.size(), w.rules.of('ann'), w.rules.whose(hole)]).toEqual([1, [hole], 'ann']);
  });
  it('is less for who came today, though the world has slept since', () => {
    const w = world();
    w.rules.came('eve', 0, 'eves');
    for (let i = 0; i < 6; i++) w.put('eve', `${400 + i * 8}_90_400`);
    w.sleeps();
    const theirs = () => Array.from({ length: 6 }, (_, i) => `${400 + i * 8}_90_400`).filter((k) => !w.rules.mayDig('bob', k, 0, 3)).length;
    expect(theirs(), 'plots of hers').toBe(4);
    w.rules.came('eve', 60_000, 'eves');
    expect(w.builds('eve', 3000)).toBeLessThan(2000);
  });
});
