import { describe, expect, it } from 'vitest';
import { hoards, laneless } from '../../scripts/dev/lanes.mjs';

describe('a Mac is asked for in a lane', () => {
  const flow = (...jobs) => `on: push\nconcurrency:\n  group: mac-x\njobs:\n${jobs.join('\n')}`;
  const job = (name, on, more = '') => `  ${name}:\n    name: x\n${more}    runs-on: ${on}\n    steps:\n      - run: echo\n`;
  it('names each job that asks for one outside', () => {
    const lane = '    concurrency: { group: mac-other, queue: max }\n', own = '    concurrency: { group: mine }\n';
    expect(laneless('a.yml', flow(job('one', 'macos-26'), job('two', 'macos-26', lane), job('three', 'ubuntu-24.04'), job('four', 'macos-26', own)))).toEqual(['one', 'four']);
    expect(laneless('guard.yml', flow(job('guard', 'macos-26')))).toEqual([]);
  });
  it('names what lets one branch keep the Mac that times things', () => {
    const times = (minutes) => job('time', 'macos-26', `    concurrency: { group: mac-split, queue: max }\n${minutes ? `    timeout-minutes: ${minutes}\n` : ''}`);
    const whole = (top, ...jobs) => `on: push\n${top}jobs:\n${jobs.join('\n')}`, gives = 'concurrency:\n  group: x-${{ github.ref }}\n  cancel-in-progress: true\n';
    expect(hoards(whole(gives, times(25)))).toEqual([]);
    expect(hoards(whole('', times(25)))).toHaveLength(1);
    expect(hoards(whole(gives.replace('true', 'false'), times(25)))).toHaveLength(1);
    expect(hoards(whole(gives, times(60), times(0))).join()).toMatch(/`time` may hold.*`time` may hold/s);
    expect(hoards(whole('', job('look', 'macos-26', '    concurrency: { group: mac-pictures, queue: max }\n')))).toEqual([]);
  });
});
