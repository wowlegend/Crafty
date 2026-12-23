// The browser specs a pull request changed, itself or by a helper they import, dealt over at most five machines, longest
// file first: a JSON list of lists on stdout, for the matrix of .github/workflows/specs.yml.
//   node scripts/ci/changed-specs.mjs <base ref>
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';

const DIR = 'tests/e2e';
const MACHINES = 5;
const changed = execFileSync('git', ['diff', '--name-only', '--relative', '--diff-filter=d', `${process.argv[2]}...HEAD`, '--', DIR], { encoding: 'utf8' })
  .split('\n').filter(Boolean).map((f) => f.slice(DIR.length + 1));
const files = readdirSync(DIR);
const importers = (name) => files.filter((f) => readFileSync(`${DIR}/${f}`, 'utf8').includes(`'./${name}'`));

const run = new Set();
const seen = new Set();
const visit = (name) => {
  if (seen.has(name)) return;
  seen.add(name);
  if (name.endsWith('.spec.js')) run.add(name);
  else importers(name).forEach(visit);
};
changed.forEach(visit);

const machines = [];
for (const f of [...run].sort((a, b) => statSync(`${DIR}/${b}`).size - statSync(`${DIR}/${a}`).size)) {
  const size = statSync(`${DIR}/${f}`).size;
  const least = machines.length < MACHINES ? machines[machines.push({ size: 0, files: [] }) - 1] : machines.reduce((a, b) => (b.size < a.size ? b : a));
  least.size += size;
  least.files.push(`${DIR}/${f}`);
}
console.log(JSON.stringify(machines.map((m) => m.files.join(' '))));
