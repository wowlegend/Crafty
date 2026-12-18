import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LOOKBOOK_SETS } from '../../scripts/visual/_lookbook.mjs';

// The look workflow names its sets on a runner a session cannot drive, and lookbook.mjs refuses an unknown one with exit
// 3: a set named there but missing from LOOKBOOK_SETS fails the PR's real-GPU run 20 minutes in (it did, on the PR that
// added the wild set). Every --sets the workflow passes is read here and held to the list the script checks against.
describe('the look workflow asks only for sets the lookbook knows', () => {
  it('every lookbook run in look.yml names known sets, and the wild set is among them', () => {
    const yml = readFileSync(new URL('../../../.github/workflows/look.yml', import.meta.url), 'utf8');
    const runs = [...yml.matchAll(/lookbook\.mjs[^\n]*--sets\s+(\S+)/g)].map((m) => m[1].split(','));
    expect(runs.length, 'lookbook runs with --sets in look.yml').toBeGreaterThanOrEqual(2);
    for (const sets of runs) {
      expect(sets.filter((x) => !LOOKBOOK_SETS.includes(x)), sets.join(',')).toEqual([]);
      expect(sets).toContain('wild');
    }
  });
});
