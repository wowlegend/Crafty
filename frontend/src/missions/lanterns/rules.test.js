import { describe, expect, it } from 'vitest';
import { dayOf, farOf, flightOf, FRESH, crowdOf, hangs, isleOf, LANDS, LAST, legsOf, LIGHT, lightAt, nextRoad, roadNo, roadOf, sanitize, SONG, songOf, songsOf, step, TRIALS } from './rules.ts';
import { groundAt, homeward, homewardAt, LANDS_AT, placeOf, wayAt } from './shape.ts';

describe('the Lantern Road', () => {
  it('is another road every day, with two ways on that differ, and a lord at its end', () => {
    const seen = new Set();
    for (let day = 20800; day < 20900; day++) {
      const { steps, lord } = roadOf(day);
      expect(steps.map((s) => s.length)).toEqual([1, 2, 2, 2, 1]);
      for (const [a, b] of steps.slice(1, LAST)) expect(a.trial !== b.trial && a.prize !== b.prize && a.land !== b.land, `day ${day}`).toBe(true);
      for (const two of steps.slice(1, LAST)) expect(two.some((o) => o.trial !== 'light' && o.trial !== 'song'), `day ${day}: a way with a fight on it`).toBe(true);
      expect(steps[LAST][0].trial).toBe('lord');
      expect(lord.natures.length).toBeGreaterThan(0);
      seen.add(JSON.stringify(steps));
    }
    expect(seen.size).toBe(100);
  });
  it('goes from lantern to lantern, and no word of it is taken out of turn or twice', () => {
    let s = step(FRESH, 'begin', { id: 7, day: 20818 });
    for (let at = 0; at <= LAST; at++) {
      expect(step(s, 'go', 1)).toBe(s);
      s = step(s, 'lit', at); expect(s.run.phase).toBe('gift'); expect(step(s, 'lit', at)).toBe(s);
      s = step(s, 'open', at); expect(s.run.phase).toBe(at === LAST ? 'home' : 'ways');
      if (at < LAST) s = step(s, 'go', isleOf(s.run).seed && roadOf(20818).steps[at + 1].length > 1 ? 1 : 0);
      expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
    }
    s = step(s, 'end');
    expect(s).toMatchObject({ run: null, best: LAST + 1, lit: LAST + 1, day: 20818 });
  });
  it('lets nothing that is not a road into a save', () => {
    for (const bad of [null, 3, 'x', { run: { id: -1 } }, { run: { id: 1, day: 20818, at: 99, side: 'left', phase: 'gift' }, best: 1e9 }]) {
      const s = sanitize(bad);
      expect(s.best).toBeLessThanOrEqual(10 * (LAST + 1));
      if (s.run) expect(isleOf(s.run)).toBeTruthy();
    }
  });
  it('asks more of whoever has come further, and more again of two', () => {
    for (const land of LANDS) { expect(crowdOf(land, 3).length).toBeGreaterThan(crowdOf(land, 0).length); expect(crowdOf(land, 0, 2).length).toBeGreaterThan(crowdOf(land, 0).length); }
    for (const legs of [0, 1, 5]) songsOf(legs).forEach((n, i) => { const notes = songOf({ seed: 99 }, i, legs); expect(notes).toHaveLength(n); notes.forEach((v, k) => expect(v !== notes[k - 1] && v < SONG.stones).toBe(true)); });
  });
  it('has every kind of trial once, never both of the quiet ones at one fork, and no lord in the body of the ones before', () => {
    for (let day = 20800; day < 20900; day++) for (let legs = 0, worn = []; legs < 5; legs++) {
      const { steps, lord } = roadOf(roadNo(day, legs, day % 3)), kinds = steps.slice(0, LAST).flat().map((i) => i.trial);
      expect([...kinds].sort(), `${day} ${legs}`).toEqual([...TRIALS].sort());
      expect(steps.some((s) => s.length > 1 && s.every((i) => ['light', 'song'].includes(i.trial)))).toBe(false);
      expect(kinds[0]).not.toBe('song');
      expect(worn, `${day} ${legs}`).not.toContain(lord.type); worn = [...worn, lord.type];
    }
    expect(roadOf(20818).steps[0][0].trial, 'the first road of a day begins as any fight does').toBe('crowd');
  });
  it('goes on past the lord as another road of the same day, and counts its lanterns on', () => {
    let s = { ...FRESH, run: { id: 1, day: 20818, at: LAST, side: 0, phase: 'trial' } };
    s = step(s, 'lit', LAST); expect(s.best).toBe(5); s = step(step(s, 'open', LAST), 'on');
    expect([s.run.at, s.run.phase, dayOf(s.run.day), legsOf(s.run.day)]).toEqual([0, 'trial', 20818, 1]);
    expect(roadOf(s.run.day).steps[0][0].seed).not.toBe(roadOf(20818).steps[0][0].seed);
    expect(step(step(s, 'lit', 0), 'go', 0).best).toBe(6);
    expect(sanitize(s).run).toEqual(s.run);
    expect(farOf(s.run)).toBeGreaterThan(farOf({ day: 20818, at: 3 }) - 1);
  });
  it('is the same for everybody until all five burn, and after that another every time', () => {
    const today = 20818, seen = new Set();
    let s = step(FRESH, 'begin', { id: 1, day: nextRoad(FRESH, today) });
    expect(nextRoad(step(step(s, 'lit', 0), 'end'), today), 'a road that was not finished').toBe(today);
    s = { ...s, run: null, lit: LAST + 1 };
    expect(nextRoad(s, today + 1), 'the next morning').toBe(today + 1);
    for (let i = 1; i <= 40; i++) {
      const road = nextRoad(s, today);
      expect([dayOf(road), legsOf(road), flightOf(road)]).toEqual([today, 0, i]);
      seen.add(JSON.stringify(roadOf(road).steps));
      s = step(s, 'begin', { id: i + 1, day: road });
      expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
      s = step(s, 'end');
      expect([hangs(s, today), hangs(s, today + 1)]).toEqual([road, today + 1]);
    }
    expect(seen.size).toBe(40);
    const on = step({ ...s, run: { id: 9, day: roadNo(today, 0, 7), at: LAST, side: 0, phase: 'home' } }, 'on').run.day;
    expect([dayOf(on), legsOf(on), flightOf(on)]).toEqual([today, 1, 7]);
  });
  it('goes home over every island, through none', () => {
    for (let day = 20800; day < 20830; day++) {
      const isles = roadOf(day).steps.flatMap((s, at) => s.map((isle, side) => ({ isle, at, ...placeOf(day, at, side, s.length > 1) }))), [first] = isles;
      for (const post of [[-2.5, 79], [2.5, 37], [21, 60], [-21, 56]]) for (const { isle, x, h, z } of isles) for (const w of [wayAt(0, false), { x: -4, z: LANDS_AT.z + 2 }]) {
        const from = { x: x + w.x, y: h + groundAt(isle, w.x, w.z), z: z + w.z }, to = { x: post[0], y: -54, z: post[1] }, way = homeward(from, to, first);
        expect(homewardAt(from, to, way, 1)).toMatchObject({ x: expect.closeTo(to.x, 3), y: expect.closeTo(to.y, 3), z: expect.closeTo(to.z, 3) });
        for (let k = 0.08; k < 1; k += 0.01) {
          const p = homewardAt(from, to, way, k);
          for (const o of isles) { const g = groundAt(o.isle, p.x - o.x, p.z - o.z); if (g !== null && p.y < o.h + g + 4) throw new Error(`day ${day}, k ${k.toFixed(2)}: ${(p.y - o.h - g).toFixed(1)} m over an island`); }
        }
      }
    }
  });
});

describe('the light that walks', () => {
  it('leaps far enough that one has to run after it, stays on level ground, and is in one place at any moment', () => {
    for (const seed of [1, 77, 4242, 914003]) {
      let last = lightAt(seed, 0), from = null; const leaps = [];
      for (let ms = 0; ms < 60000; ms += 20) {
        const p = lightAt(seed, ms);
        expect(Math.hypot(p.x, p.z) + LIGHT.r, `${seed} at ${ms}`).toBeLessThan(17);
        expect(Math.hypot(p.x - last.x, p.z - last.z), `${seed} at ${ms}`).toBeLessThan(0.7);
        if (p.leaps && !last.leaps) from = last;
        if (!p.leaps && last.leaps) leaps.push(Math.hypot(p.x - from.x, p.z - from.z));
        last = p;
      }
      expect(leaps.length).toBe(11);
      expect(Math.min(...leaps), `${seed}: ${leaps.map((n) => n.toFixed(1))}`).toBeGreaterThan(LIGHT.r + 2);
    }
  });
});
