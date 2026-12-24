// keyReachability.js — PURE classification of which i18n keys are actually reachable, and HOW.
//
// WHY THIS EXISTS. On 2026-08-05 eleven dead copy keys were deleted from both locales. The deletion
// itself was correct. The ANALYSIS that authorized it was a hand-run bash pipeline with no test, no
// mutation proof and no denominator guard — in a repo where every gate is RED-first and mutation-proven.
// The discipline was applied to the code and skipped for the DECISION, which is the irreversible half:
// a wrong gate goes red and you fix it, a wrong deletion ships and two translators never see the string
// again.
//
// That pipeline was wrong FOUR times before it was right, and each near-miss is now a fixture below:
//
//   1. `rarity.common` matched `rarity-common`      -- an unescaped `.` in a regex is "any character".
//   2. `ui.level` matched `ui.level_short`          -- a PREFIX match is not a key match.
//   3. `C.rarity.common` counted as a usage         -- that is a colour-token property path, not a key.
//   4. `ui.level` looked dead and is a TEST FIXTURE -- i18n.test.js uses it to prove interpolation.
//
// Reachability is not one bit, which is the deeper lesson: "unreferenced by a grep of src/" collapses
// five genuinely different states into one, and three of them are alive. So this reports a KIND per key
// and the caller decides what is safe to remove. Pure (strings in, verdicts out) so the four regressions
// above are unit-testable without a filesystem.

/** Escape a key for literal use inside a RegExp. Near-miss #1 lived exactly here. */
export const escapeKey = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A key is reached by a literal call when the source contains `t('key')` with THAT key and nothing
 * more — the closing quote is what makes it a whole-key match rather than a prefix (near-miss #2).
 */
export const literalCallRe = (key: string) => new RegExp(`(?<![A-Za-z0-9_$])t\\(\\s*['"\`]${escapeKey(key)}['"\`]`);

/**
 * A bare key in a data table: the key appears as a complete QUOTED string, but not through t(). The
 * quotes separate it from `C.rarity.common`, a property path that merely ends in the same characters
 * (near-miss #3), and the negative lookahead separates a USE from a DEFINITION (near-miss #5).
 *
 * `{ labelKey: 'ui.build' }` is a use -- the key sits on the value side.
 * `{ 'ui.level': 'Level {n}' }` is the dictionary DEFINING it, and counting that as a use is what made
 * the first version of this file vacuous: every key matched its own definition, so `dead` was
 * unreachable and the classifier would have blessed any deletion list handed to it. A rule beats
 * excluding strings.js by path (the first arm of `on ? 'a.b' : 'a.c'` is a use too, told by its `?`), which would silently stop working the day the dictionary moves.
 */
export const bareKeyRe = (key: string) => {
  const quoted = `['"\`]${escapeKey(key)}['"\`]`;
  return new RegExp(`\\?\\s*${quoted}|${quoted}(?!\\s*:)`); // `held ? 'a.key' : 'b.key'` uses both
};

/**
 * Comments are not code. `// 'ui.level' is the interpolation fixture` is a mention, and a mention kept
 * `ui.level` alive in the first run of this classifier against the real dictionary.
 */
export function stripComments(src: string) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((line) => line.replace(/(^|[^:'"\`])\/\/.*$/, '$1'))
    .join('\n');
}

/**
 * Dynamic call sites, e.g. t(`spell.${s.spell}`), and keys made first and asked for later (a card's title: `mission.${id}.title`). Returns the static PREFIXES, so `spell.fire` can be
 * recognised as reachable even though no literal names it. This is deliberately generous: a key wrongly
 * called reachable costs a translator one stale line, while a key wrongly called dead is unrecoverable
 * copy.
 */
export function dynamicPrefixes(sources: readonly string[]) {
  const out = new Set<string>();
  const re = /(?:(?<![A-Za-z0-9_$])t\(\s*`([^`$]*)|`([a-z]\w*\.(?:\w+\.)*))\$\{/g;
  for (const src of sources) for (const m of src.matchAll(re)) { const at = m[1] || m[2]; if (at) out.add(at); }
  return [...out];
}

/** The files that quote each word: every pattern above wants the whole key between quotes, so it is looked for in these alone. */
function quotedIn(files: readonly string[]) {
  const by = new Map<string, string[]>();
  for (const file of files) {
    for (const word of new Set(file.match(/(?<=['"`])[^'"`]+(?=['"`])/g))) {
      const named = by.get(word);
      if (named) named.push(file);
      else by.set(word, [file]);
    }
  }
  return (key: string) => by.get(key) ?? [];
}

export const KINDS = ['literal', 'dynamic', 'table', 'fixture', 'dead'] as const;
export type Reach = (typeof KINDS)[number];

/**
 * Classify every key by HOW it is reached: `keys` are the dictionary's (en), the rest the contents of the source files
 * and of the test corpus.
 */
export function classifyKeys(keys: readonly string[], srcFiles: readonly string[], testFiles: readonly string[] = []) {
  const src = srcFiles.map(stripComments);
  const tests = testFiles.map(stripComments);
  const inSrc = quotedIn(src), inTests = quotedIn(tests);
  const prefixes = dynamicPrefixes(src);
  const out: Record<string, Reach> = {};
  for (const key of keys) {
    const lit = literalCallRe(key);
    const bare = bareKeyRe(key);
    if (inSrc(key).some((s) => lit.test(s))) out[key] = 'literal';
    else if (prefixes.some((p) => key.startsWith(p))) out[key] = 'dynamic';
    else if (inSrc(key).some((s) => bare.test(s))) out[key] = 'table';
    else if (inTests(key).some((s) => bare.test(s) || lit.test(s))) out[key] = 'fixture';
    else out[key] = 'dead';
  }
  return out;
}

/** Keys safe to delete: reached from nowhere, not even a test. */
export const deadKeys = (verdicts: Readonly<Record<string, Reach>>) => Object.keys(verdicts).filter((k) => verdicts[k] === 'dead').sort();

/** Count per kind — the DENOMINATOR the original pipeline never printed. */
export function tallyKinds(verdicts: Readonly<Record<string, Reach>>) {
  const t = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Reach, number>;
  for (const k of Object.keys(verdicts)) t[verdicts[k]]++;
  return t;
}
