import { describe, expect, it } from 'vitest';
import { FRESH, crowdOf, isleOf, LANDS, LAST, roadOf, sanitize, SONG, songOf, step } from './rules.ts';

describe('the Lantern Road', () => {
  it('is another road every day, with two ways on that differ, and a lord at its end', () => {
    const seen = new Set();
    for (let day = 20800; day < 20900; day++) {
      const { steps, lord } = roadOf(day);
      expect(steps.map((s) => s.length)).toEqual([1, 2, 2, 2, 1]);
      for (const [a, b] of steps.slice(1, LAST)) expect(a.trial !== b.trial && a.prize !== b.prize && a.land !== b.land, `day ${day}`).toBe(true);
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
      expect(s.best).toBeLessThanOrEqual(LAST + 1);
      if (s.run) expect(isleOf(s.run)).toBeTruthy();
    }
  });
  it('asks more of whoever has come further, and more again of two', () => {
    for (const land of LANDS) { expect(crowdOf(land, 3).length).toBeGreaterThan(crowdOf(land, 0).length); expect(crowdOf(land, 0, 2).length).toBeGreaterThan(crowdOf(land, 0).length); }
    SONG.rounds.forEach((n, i) => { const notes = songOf({ seed: 99 }, i); expect(notes).toHaveLength(n); notes.forEach((v, k) => expect(v !== notes[k - 1] && v < SONG.stones).toBe(true)); });
  });
});
