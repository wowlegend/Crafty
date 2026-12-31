// The two rules against a flood (scripts/cloud/flood-rules.mjs) stand outside the repository once they are set, so nothing here may outgrow them.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DOORS, FOLDERS, MUSIC, RULES, stopped } from '../../scripts/cloud/flood-rules.mjs';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

it('let every file through that players are given', () => {
  expect(stopped(new URL('../../public', import.meta.url).pathname), 'put it into one of the folders there: a new name at the top would be shut out of the live game').toEqual([]);
});

it('know every door of the server', () => {
  const doors = [...read('cloud/worker.ts').matchAll(/pathname === '([^']+)'/g)].map((m) => m[1]);
  expect(doors.toSorted()).toEqual(DOORS.toSorted());
});

it('and what is missing from a folder of files does not start the server, and no browser keeps that answer: a page looks again half a second later', () => {
  const first = JSON.parse(/"run_worker_first": (\[[^\]]*\])/.exec(read('../wrangler.jsonc'))[1]);
  expect(first.toSorted()).toEqual(['/api/*', `${MUSIC}*`, ...FOLDERS.map((f) => `!/${f}/*`)].toSorted());
  for (const f of FOLDERS) expect(Number(new RegExp(`^/${f}/\\*\\n.*max-age=(\\d+)`, 'm').exec(read('public/_headers'))?.[1] ?? 0), f).toBe(0);
});

it('fit in what Cloudflare takes', () => {
  for (const { expression } of Object.values(RULES)) expect(expression.length).toBeLessThan(4096);
});
