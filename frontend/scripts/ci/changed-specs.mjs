// The browser specs a pull request changed, itself or by a helper they import: `blind=` those that draw nothing, for a machine with no
// graphics card, and `drawn=` the others (.github/workflows/specs.yml).
//   node scripts/ci/changed-specs.mjs <base ref>
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { isBlind } from './full-suite.mjs';

const DIR = 'tests/e2e';
const files = readdirSync(DIR);
const run = new Set();
const seen = new Set();
const visit = (name) => {
  if (seen.has(name)) return;
  seen.add(name);
  if (name.endsWith('.spec.js')) run.add(name);
  else files.filter((f) => readFileSync(`${DIR}/${f}`, 'utf8').includes(`'./${name}'`)).forEach(visit);
};
execFileSync('git', ['diff', '--name-only', '--relative', '--diff-filter=d', process.argv[2], 'HEAD', '--', DIR], { encoding: 'utf8' })
  .split('\n').filter(Boolean).map((f) => f.slice(DIR.length + 1)).forEach(visit);
const { blind = [], drawn = [] } = Object.groupBy([...run].map((f) => `${DIR}/${f}`), (f) => (isBlind(readFileSync(f, 'utf8')) ? 'blind' : 'drawn'));
console.log(`blind=${blind.join(' ')}\ndrawn=${drawn.join(' ')}`);
