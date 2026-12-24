// The speed run's judgement (scripts/perf/_speed.mjs): what counts as slower on a machine whose own speed wanders, and whose it is.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { drawnFrames } from '../../scripts/perf/_playPerf.mjs';
import { compare, drift, fails, marginOf, narrow, sortFindings, tell, turns, verdict } from '../../scripts/perf/_speed.mjs';

/** Turns taken in order on a machine that is `at(i)` times as slow at the i-th, the new build costing `by` times the old. */
const timed = (by, at = () => 1, first = 'was', base = 12) => turns(4, first).map((side, i) => ({ side, main: base * at(i) * (side === 'now' ? by : 1), frame: (base + 2) * at(i) * (side === 'now' ? by : 1) }));

describe('what counts as slower', () => {
  it('sets each turn against the one beside it, so a machine that slows down by half on the way says nothing of the build', () => {
    const drifting = (i) => 1 + i * 0.07;
    expect(turns(2)).toEqual(['was', 'now', 'now', 'was']);
    expect(turns(1, 'now')).toEqual(['now', 'was']);
    expect(fails([timed(1, drifting)])).toBe(null);
    expect(compare(timed(1, drifting), 'main').crept).toBe(false);
    expect(fails([timed(1.25, drifting)])?.ratio).toBeGreaterThan(1.15);
  });
  it('takes no notice of one turn that a neighbour spoiled, whichever build had it', () => {
    expect(fails([timed(1, (i) => (i === 1 ? 2.5 : 1))])).toBe(null);
    expect(fails([timed(1.3, (i) => (i === 3 ? 2.5 : 1))])?.ratio).toBeCloseTo(1.3, 1);
  });
  it('believes a scene only when every timing agrees, and then says the mildest', () => {
    expect(fails([timed(1.4), timed(1.3), timed(1.02)])).toBe(null);
    expect(fails([timed(1.4), []])).toBe(null);
    expect(fails([timed(1.4), timed(1.2)])).toMatchObject({ ratio: 1.2 });
  });
  it('holds the village and a crowded night to a tenth', () => {
    expect(fails([timed(1.12)], marginOf('walk'))).toBe(null);
    for (const scene of ['village', 'night']) expect(fails([timed(1.12), timed(1.13)], marginOf(scene)), scene).toMatchObject({ metric: 'main' });
  });
  it('counts a tick on which nothing was drawn as part of the next frame, not as a quick one', () => {
    expect(drawnFrames([[16, 9], [0.01, 0], [0.01, 0.1], [40, 12], [16, 0]])).toEqual([[16, 9], [40.02, 12.1]]);
  });
  it('leaves alone a share of a frame too short for anyone to notice', () => {
    expect(fails([timed(1.2, undefined, 'was', 0.4)])).toBe(null);
  });
  it('sees a card that is slower behind a page that is not', () => {
    const s = timed(1).map((t) => (t.side === 'now' ? { ...t, frame: t.frame * 1.3 } : t));
    expect(fails([s])).toMatchObject({ metric: 'frame', was: 14, now: 18.2 });
  });
});

describe('whose it is', () => {
  const units = [1, 2, 3, 4, 5].map((n) => ({ pr: n, before: `s${n - 1}`, after: `s${n}` }));
  it('finds the landing by halves, and names what is left when the time is up', async () => {
    const from3 = async (sha) => Number(sha.slice(1)) >= 3;
    expect((await narrow(units, from3, () => true)).map((u) => u.pr)).toEqual([3]);
    let asked = 0;
    expect((await narrow(units, from3, () => asked++ < 1)).map((u) => u.pr)).toEqual([1, 2, 3]);
  });
  it('does not blame a new landing for what was slow before it, unless it is slower again', () => {
    const known = [{ tier: 'high', scene: 'walk', metric: 'main', ratio: 1.2, by: ['#7'], since: 'old' }];
    const now = (ratio) => sortFindings([{ tier: 'high', scene: 'walk', metric: 'main', was: 10, now: 10 * ratio, ratio }], known);
    expect(now(1.24).old).toMatchObject([{ by: ['#7'], since: 'old' }]);
    expect(now(1.5)).toMatchObject({ old: [], fresh: [{ grew: true }] });
    // Seen a little less slow one day and as slow as ever the next, it is still the old one.
    expect(sortFindings(now(1.16).old, now(1.16).old).old[0].ratio).toBe(1.2);
  });
});

describe('what it says', () => {
  const slow = (n, by) => ({ tier: 'high', scene: 'walk', metric: 'main', was: 12.1, now: 14.9, ratio: 1.23 + n / 100, by });
  it('names the scene, before and after, and the PRs, within a status line', () => {
    expect(tell([slow(0, ['#277', '#295'])])).toBe('slower: walk on high 12.1 to 14.9 ms on the page (+23%): #277 or #295');
    const many = tell([slow(0, Array.from({ length: 40 }, (_, i) => `#${300 + i}`)), slow(1, [])]);
    expect(many.length).toBeLessThanOrEqual(138);
    expect(many).toMatch(/and 1 more: #300 or .* or \d+ more$/);
  });
  it('moves the last good build on only when nothing went untimed, and nothing crept until it has for three runs', () => {
    expect(verdict({ slow: [] })).toMatchObject({ state: 'success', good: true });
    expect(verdict({ slow: [], crept: [slow(-13, [])] })).toMatchObject({ state: 'success', good: false });
    expect(verdict({ slow: [], crept: [slow(-13, [])], held: 2 })).toMatchObject({ state: 'success', good: true });
    expect(verdict({ slow: [], missing: ['rift on high'] })).toMatchObject({ state: 'error', good: false });
    expect(verdict({ slow: [slow(0, ['#1'])], missing: ['rift on high'] })).toMatchObject({ state: 'failure', good: false });
    expect(verdict({ slow: [], threw: ['x is undefined (med)'] })).toEqual({ state: 'error', good: false, text: 'the page threw: x is undefined (med)' });
  });
  it('does not call a build quick whose page throws as it draws', () => {
    const at = (p) => fileURLToPath(new URL(p, import.meta.url));
    const said = execFileSync(process.execPath, ['--import', at('./_noBrowser.mjs'), at('../../scripts/perf/speed.mjs'), '--was', '/x/was', '--now', '/x/now', '--tiers', 'high', '--scenes', 'walk', '--no-card'], { encoding: 'utf8' });
    expect(said.trim().split('\n').at(-1)).toBe('the page threw: boom (high)');
  });
});

describe('a long session', () => {
  const rise = { heapMB: { by: 1.1, least: 10 } };
  const rounds = (heap) => Array.from({ length: 24 }, (_, i) => ({ cycle: Math.floor(i / 3), heapMB: heap(Math.floor(i / 3), i % 3) }));
  it('says what grew over the rounds, not what the first one filled or a round goes through', () => {
    expect(drift(rounds((c, leg) => (c ? 200 : 90) + leg * 60), rise)[0].rose).toBe(false);
    expect(drift(rounds((c, leg) => 200 + c * 12 + leg * 60), rise)[0].rose).toBe(true);
  });
});
