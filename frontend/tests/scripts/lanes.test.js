import { describe, expect, it } from 'vitest';
import { laneless } from '../../scripts/dev/lanes.mjs';

describe('a Mac is asked for in a lane', () => {
  const flow = (...jobs) => `on: push\nconcurrency:\n  group: mac-x\njobs:\n${jobs.join('\n')}`;
  const job = (name, on, more = '') => `  ${name}:\n    name: x\n${more}    runs-on: ${on}\n    steps:\n      - run: echo\n`;
  it('names each job that asks for one outside', () => {
    const lane = '    concurrency: { group: mac-other, queue: max }\n', own = '    concurrency: { group: mine }\n';
    expect(laneless('a.yml', flow(job('one', 'macos-26'), job('two', 'macos-26', lane), job('three', 'ubuntu-24.04'), job('four', 'macos-26', own)))).toEqual(['one', 'four']);
    expect(laneless('guard.yml', flow(job('guard', 'macos-26')))).toEqual([]);
  });
});
