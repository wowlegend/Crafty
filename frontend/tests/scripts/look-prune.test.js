import { describe, it, expect } from 'vitest';
import { lookRefsToPrune, KEEP_DAYS } from '../../scripts/ci/look-prune.mjs';

// scripts/ci/look-prune.mjs — which look sheets (refs/look/<sha>) a scheduled run deletes. A wrong answer deletes a
// sheet someone still reads, and a ref deletion cannot be undone, so every way of keeping one is pinned here.

const NOW = Date.parse('2026-12-17T00:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();
const sheet = (sha, d) => ({ ref: `refs/look/${sha}`, date: d == null ? null : daysAgo(d) });

describe('the look-sheet prune', () => {
  it('deletes a sheet older than the window and keeps a younger one', () => {
    expect(lookRefsToPrune([sheet('old', KEEP_DAYS + 1), sheet('young', KEEP_DAYS - 1)], [], NOW)).toEqual(['refs/look/old']);
  });
  it('keeps main\'s last look pushes whatever their age', () => {
    expect(lookRefsToPrune([sheet('mainA', 400), sheet('pr', 400)], ['mainA'], NOW)).toEqual(['refs/look/pr']);
  });
  it('keeps a sheet whose date it could not read', () => {
    expect(lookRefsToPrune([sheet('nodate', null), { ref: 'refs/look/junk', date: 'not a date' }], [], NOW)).toEqual([]);
  });
});
