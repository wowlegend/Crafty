// fragments-fold.mjs — every decisions fragment passes the fold's own check, at the commit.
//
// A fragment in docs/superpowers/decisions.d is data no unit test imports, so the commit's `vitest related` never reads
// one; tests/scripts/land.test.js does, but only in the full unit suite, which the commit does not run. A fragment with
// no dated "## " heading then reached CI and failed there (2026-12-18). This runs land.mjs's own fragmentMap on each.
//
//   node scripts/ci/fragments-fold.mjs    exit 1 naming each fragment that would not fold
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fragmentMap } from '../dev/land.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = join(ROOT, 'docs/superpowers/decisions.d');

/** The fragments that would not fold, each with the fold's reason. */
function unfoldable(dir = DIR) {
  const bad = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'README.md').sort()) {
    try { fragmentMap(readFileSync(join(dir, name), 'utf8'), 1, name); } catch (e) { bad.push(e.message); }
  }
  return bad;
}

if (import.meta.main) {
  const bad = unfoldable();
  for (const why of bad) console.error(`fragments-fold: ${why}`);
  if (bad.length) process.exitCode = 1;
  else console.log('✓ fragments-fold: every decisions fragment folds');
}
