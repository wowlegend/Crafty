import { describe, it, expect } from 'vitest';
import { verdict, cpuOf, failedTests, SLOW_CPU } from '../../scripts/ci/slow-cpu-rerun.mjs';

/**
 * The 9V45 rerun (scripts/ci/slow-cpu-rerun.mjs): a failed CI run is rerun once, and only when every failed play-test
 * shard ran on the one CPU that cannot hold the e2e budgets. Each case drives the pure verdict or the log readers.
 *
 * Mutation-Proof: each observed RED with scripts/dev/mutate.sh: V1 the attempt guard dropped -> the second-attempt
 * case; V2 a shard off the slow CPU ignored -> the mixed-CPU case; V3 a non-shard failure ignored -> the unit-job case.
 */

const shard = (n, cpu, conclusion = 'failure') => ({ name: `e2e (playwright) ${n}/12`, conclusion, cpu });
const ok = (name) => ({ name, conclusion: 'success' });
const judge = (name) => ({ name, conclusion: 'failure' });
const SLOW = `${SLOW_CPU} 96-Core Processor`;

describe('verdict: rerun once, only when every failed shard ran on the slow CPU', () => {
  it('reruns a first attempt whose only failed shards ran on the 9V45, with the judges that failed with them', () => {
    const v = verdict({ attempt: 1, jobs: [ok('unit · lint · knip · build'), shard(4, SLOW), shard(9, SLOW, 'cancelled'), shard(5, 'Intel(R) Xeon(R) 6975P-C', 'success'), judge('ci ok'), judge('runtime reach (merged)')] });
    expect(v.rerun, v.why).toBe(true);
    expect(v.failed.map((j) => j.name)).toEqual(['e2e (playwright) 4/12', 'e2e (playwright) 9/12', 'ci ok', 'runtime reach (merged)']);
  });

  it('never reruns a second attempt: a rerun that fails again stands', () => {
    expect(verdict({ attempt: 2, jobs: [shard(4, SLOW), judge('ci ok')] }).rerun).toBe(false);
  });

  it('never reruns a run whose commit is no longer its branch\'s head: a newer push cancelled it', () => {
    expect(verdict({ attempt: 1, superseded: true, jobs: [shard(4, SLOW, 'cancelled'), judge('ci ok')] }).rerun).toBe(false);
    expect(verdict({ attempt: 1, superseded: false, jobs: [shard(4, SLOW, 'cancelled'), judge('ci ok')] }).rerun).toBe(true);
  });

  it('keeps the run red when any failed shard ran on another CPU, or named none', () => {
    expect(verdict({ attempt: 1, jobs: [shard(4, SLOW), shard(2, 'Intel(R) Xeon(R) 6975P-C'), judge('ci ok')] }).rerun).toBe(false);
    expect(verdict({ attempt: 1, jobs: [shard(4, null), judge('ci ok')] }).rerun).toBe(false);
    expect(verdict({ attempt: 1, jobs: [shard(7, 'AMD EPYC 9V74 80-Core Processor', 'cancelled'), judge('ci ok')] }).rerun).toBe(false);
  });

  it('keeps the run red when a job other than the shards and their judges failed', () => {
    expect(verdict({ attempt: 1, jobs: [judge('unit · lint · knip · build'), shard(4, SLOW), judge('ci ok')] }).rerun).toBe(false);
  });

  it('does nothing for a green run, or a red one with no failed shard', () => {
    expect(verdict({ attempt: 1, jobs: [ok('ci ok'), shard(1, SLOW, 'success')] }).rerun).toBe(false);
    expect(verdict({ attempt: 1, jobs: [judge('ci ok')] }).rerun).toBe(false);
    expect(verdict({ attempt: 1, jobs: [] }).rerun).toBe(false);
  });
});

describe('the log readers', () => {
  const log = [
    '2026-12-18T23:20:00.1Z \u001b[36;1mecho "[runner] $(nproc) cores · $(grep -m1 ...)"\u001b[0m',
    '2026-12-18T23:20:00.2Z [runner] 4 cores · AMD EPYC 9V45 96-Core Processor · 15 GB · load 0.86 0.22 0.07',
    '2026-12-18T23:40:00.0Z   ✘   5 tests/e2e/first-night.spec.js:14:8 › (b) horn: one at the crossing (2.1m)',
    '2026-12-18T23:44:00.0Z   ✘   6 tests/e2e/first-night.spec.js:14:8 › (b) horn: one at the crossing (retry #1) (2.0m)',
    '2026-12-18T23:46:00.0Z   ✓   7 tests/e2e/forge.spec.js:12:3 › the Forge opens (31.2s)',
  ].join('\n');

  it('reads the CPU from the runner line, not from the echoed command, and null where there is none', () => {
    expect(cpuOf(log)).toBe('AMD EPYC 9V45 96-Core Processor');
    expect(cpuOf('no runner line here')).toBeNull();
  });

  it('lists each failed test once across its tries, and no passed test', () => {
    expect(failedTests(log)).toEqual(['tests/e2e/first-night.spec.js:14:8 › (b) horn: one at the crossing']);
  });
});
