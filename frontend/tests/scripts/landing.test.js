import { describe, it, expect } from 'vitest';
import { afterRed, boarding } from '../../scripts/ci/train.mjs';
import { mergeRegistry } from '../../scripts/ci/registry-merge.mjs';
import { failedSpecs, landings, unplayable } from '../../scripts/ci/guard.mjs';

const row = (id, state, note) => JSON.stringify({ id, state, note });
const file = (...rows) => `${rows.join('\n')}\n`;

describe('the train after a red round', () => {
  it('stops a lone rider, stops the riders red on their own, and otherwise splits them', () => {
    expect(afterRed([4], {})).toEqual({ stop: [4], next: [] });
    expect(afterRed([4, 5, 6], { 4: 'success', 5: 'failure', 6: null })).toEqual({ stop: [5], next: [4, 6] });
    expect(afterRed([4, 5, 6], { 4: 'success', 5: 'success', 6: 'success' })).toEqual({ stop: [], next: [4, 5] });
  });
});

describe('who boards the train', () => {
  it('keeps a PR that is red on its own back while a sound one waits, and lets it ride when alone', () => {
    expect(boarding([4, 5, 6], { 4: 'failure', 5: 'success', 6: null })).toEqual([5, 6]);
    expect(boarding([4], { 4: 'failure' })).toEqual([4]);
  });
});

describe('the registry merge', () => {
  it('takes the side that changed a row, keeps both sides\' new rows, and never leaves an id twice', () => {
    const base = file(row('a', 'open', ''), row('b', 'open', ''), row('c', 'open', ''));
    const ours = file(row('a', 'closed', 'ours'), row('b', 'open', ''), row('c', 'open', ''), row('x', 'open', ''));
    const theirs = file(row('a', 'open', ''), row('b', 'closed', 'theirs'), row('c', 'open', ''), row('y', 'open', ''));
    expect(mergeRegistry(base, ours, theirs)).toBe(file(row('a', 'closed', 'ours'), row('b', 'closed', 'theirs'), row('c', 'open', ''), row('x', 'open', ''), row('y', 'open', '')));
  });
  it('keeps the copy further along where both changed it, and drops a row one side deleted', () => {
    const base = file(row('a', 'open', ''), row('b', 'open', ''));
    expect(mergeRegistry(base, file(row('a', 'closed', 'ours')), file(row('a', 'open', 'theirs'), row('b', 'open', '')))).toBe(file(row('a', 'closed', 'ours')));
  });
});

describe('the guard', () => {
  it('reads the failed specs and their errors out of a nested report', () => {
    const report = { suites: [{ file: 'a.spec.js', specs: [], suites: [{ specs: [
      { ok: true, title: 'fine' },
      { ok: false, title: 'bad', tests: [{ results: [{ errors: [{ message: 'pageerror: boom' }] }] }] },
    ] }] }] };
    expect(failedSpecs([report])).toEqual([{ file: 'a.spec.js', titles: ['bad'], errors: 'pageerror: boom\n' }]);
  });
  it('reverts for a game that cannot be played, never for a moved expectation', () => {
    expect(unplayable('pageerror: x is not defined')).toBe(true);
    expect(unplayable('SETUP: the world never built (isSpawnChunkLoaded) within 90000 ms')).toBe(true);
    expect(unplayable('expect(received).toBe(expected) // Expected: 9, Received: 8')).toBe(false);
  });
  it('lists main\'s landings from the last good commit to the head, oldest first, and nothing when they do not meet', () => {
    const activity = [{ before: 'c', after: 'd' }, { before: 'b', after: 'c' }, { before: 'a', after: 'b' }];
    expect(landings(activity, 'b', 'd')).toEqual([{ before: 'b', after: 'c' }, { before: 'c', after: 'd' }]);
    expect(landings(activity, 'z', 'd')).toBe(null);
  });
});
