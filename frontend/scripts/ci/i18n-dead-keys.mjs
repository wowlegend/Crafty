// i18n-dead-keys.mjs — the COMMAND the next copy deletion is supposed to consume.
//
// The 2026-08-05 deletion of eleven keys was authorized by a hand-run bash pipeline: no test, no
// mutation proof, no denominator. It was wrong four times before it was right (an unescaped `.` matched
// `rarity-common`; a prefix match claimed `ui.level_short` as `ui.level`; the colour token
// `C.rarity.common` counted as a usage; and `ui.level` looked dead while being the fixture that proves
// interpolation). Every gate in this repo is RED-first and mutation-proven, and the ANALYSIS that
// authorized an IRREVERSIBLE change was the one thing that was not.
//
// So the judgment moved into `src/i18n/keyReachability.ts`, which is pure and carries those four
// near-misses as regression fixtures, and this is its command-line face. Reachability is reported by
// KIND, because "not found by a grep of src/" silently merges five different states and three of them
// are alive.
//
// Read the DENOMINATOR, not the list: if `total` does not match the dictionary, the classifier saw a
// different corpus than you think it did, and its dead set is a claim about nothing.
import { readFileSync, globSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STRINGS } from '../../src/i18n/strings.ts';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.ts';
import { CREATURE_STRINGS } from '../../src/i18n/creatureStrings.ts';
import { MENU_STRINGS } from '../../src/i18n/menuStrings.ts';
import { COUNTER_STRINGS } from '../../src/i18n/counterStrings.ts';
import { COOP_STRINGS } from '../../src/net/ui/coopStrings.ts';
import { WORDS as ENDING_WORDS } from '../../src/ui/ending/words.ts';
import { classifyKeys, deadKeys, tallyKinds } from '../../src/i18n/keyReachability.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '../..');

const read = (rel) => readFileSync(resolve(APP, rel), 'utf8');
const glob = (pattern) => globSync(pattern, { cwd: APP }).sort();
const isTestPath = (p) => /\.test\.[jt]sx?$/.test(p);

// The chunks' own lines join STRINGS at run time (night/night.js, creatures/creatureChunk.js), and the key-resolution
// gate (tests/i18n/key-resolution.test.js) merges them before it classifies: so does this, or a dead night line the
// gate names would be missing from the list it says to confirm with. Each merge adds a key once, so a second call
// changes nothing.
const NIGHT_KEYS = new Set(Object.keys(NIGHT_STRINGS.en));
const CREATURE_KEYS = new Set(Object.keys(CREATURE_STRINGS.en));
const COUNTER_KEYS = new Set(Object.keys(COUNTER_STRINGS.en));
export function tableKeys() {
  mergeStrings(NIGHT_STRINGS);
  mergeStrings(CREATURE_STRINGS);
  mergeStrings(MENU_STRINGS);
  mergeStrings(COUNTER_STRINGS);
  mergeStrings(COOP_STRINGS);
  mergeStrings(ENDING_WORDS);
  return Object.keys(STRINGS.en);
}
/** Where a key's two locales live, for the advice that names the file to remove it from. */
export const homeOf = (k) => (NIGHT_KEYS.has(k) ? 'src/night/nightStrings.ts'
  : CREATURE_KEYS.has(k) ? 'src/i18n/creatureStrings.ts'
  : MENU_STRINGS.en[k] ? 'src/i18n/menuStrings.ts' : COUNTER_KEYS.has(k) ? 'src/i18n/counterStrings.ts' : 'src/i18n/strings.ts and src/i18n/zhStrings.ts');

export function report() {
  const keys = tableKeys();
  const srcAll = glob('src/**/*.{js,jsx,ts,tsx}');
  // A colocated *.test.js under src/ is TEST corpus, not source. Counting it as source would mark every
  // test-only fixture "reachable" and hide exactly the case near-miss #4 was about.
  const srcOnly = srcAll.filter((p) => !isTestPath(p)).map(read);
  const tests = glob('tests/**/*.{js,jsx,ts,tsx}').map(read).concat(srcAll.filter(isTestPath).map(read));
  const verdicts = classifyKeys(keys, srcOnly, tests);
  return {
    keys,
    verdicts,
    tally: tallyKinds(verdicts),
    dead: deadKeys(verdicts),
    srcFiles: srcOnly.length,
    testFiles: tests.length
  };
}

if (import.meta.main) {
  const r = report();
  const t = r.tally;
  console.log(`i18n reachability: ${r.keys.length} keys over ${r.srcFiles} src + ${r.testFiles} test files`);
  console.log(`  literal ${t.literal} · dynamic ${t.dynamic} · table ${t.table} · fixture ${t.fixture} · dead ${t.dead}`);
  if (Object.values(t).reduce((a, b) => a + b, 0) !== r.keys.length) {
    console.error('  DENOMINATOR MISMATCH — the kinds do not sum to the dictionary. Do not trust the list below.');
    process.exit(1);
  }
  if (r.dead.length === 0) {
    console.log('\n  no dead keys.');
  } else {
    console.log(`\n  DEAD (${r.dead.length}) — reached by no literal call, no dynamic prefix, no data table, no test:`);
    for (const k of r.dead) console.log(`    ${k}  (${homeOf(k)})`);
    console.log('\n  Remove from BOTH locales, in the file named beside each key. A key here is safe by construction,');
    console.log('  not by inspection — which is the whole difference from the pipeline this replaces.');
  }
}
