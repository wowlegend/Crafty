import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LOOKBOOK_SETS } from '../../scripts/visual/_lookbook.mjs';

// The look workflow names its sets on a runner a session cannot drive, and lookbook.mjs refuses an unknown one with exit
// 3: a set named there but missing from LOOKBOOK_SETS fails the PR's real-GPU run 20 minutes in (it did, on the PR that
// added the wild set). Every --sets the workflow passes is read here and held to the list the script checks against.
// The judged runs (into look/frames and look/frames-webgpu) carry the wild set; the dragon arena's report-only run
// (into look/frames-dragon, item 857) is its own set.
describe('the look workflow asks only for sets the lookbook knows', () => {
  it('every lookbook run in look.yml names known sets, and each judged run has the wild set', () => {
    const yml = readFileSync(new URL('../../../.github/workflows/look.yml', import.meta.url), 'utf8');
    const runs = [...yml.matchAll(/lookbook\.mjs[^\n]*--out\s+(\S+)[^\n]*--sets\s+(\S+)/g)]
      .map((m) => ({ out: m[1], sets: m[2].split(',') }));
    const judged = runs.filter((r) => /\/frames(-webgpu)?$/.test(r.out));
    expect(runs.length, 'lookbook runs with --out and --sets in look.yml').toBe(
      [...yml.matchAll(/lookbook\.mjs[^\n]*--sets/g)].length);
    expect(judged.map((r) => r.out), 'the judged runs').toEqual(['../look/frames', '../look/frames-webgpu']);
    for (const { sets } of runs) expect(sets.filter((x) => !LOOKBOOK_SETS.includes(x)), sets.join(',')).toEqual([]);
    for (const { sets } of judged) expect(sets).toContain('wild');
  });
});
