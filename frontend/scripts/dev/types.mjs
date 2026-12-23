#!/usr/bin/env node
/**
 * `npm run types`: TypeScript over the game, in about two seconds. It fails on what THIS change adds, never on what main
 * already has, so nobody is stopped by another's mistake and there is no baseline file to keep.
 *
 *   node scripts/dev/types.mjs             against where this branch left origin/main
 *   node scripts/dev/types.mjs --base REF  against another commit
 *   node scripts/dev/types.mjs --all [ui]  everything there is, with a word to filter by
 *
 * TypeScript files are checked strictly (tsconfig.json) and the JavaScript that is left loosely (tsconfig.js.json).
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CONFIGS = ['tsconfig.json', 'tsconfig.js.json'];
const CACHE = join(APP, 'node_modules/.cache/crafty-types');
const isTs = (file) => /\.tsx?$/.test(file);

/**
 * What the checker says of JavaScript only because nobody wrote the type. A shape it worked out by itself (`{ a: number }`) is a
 * guess: the code goes on to add a field or pass one more option. A type with a name, a module's exports, a string and a
 * number are facts. Tried on 70 landed PRs: with these out, what was left was nearly all worth fixing.
 */
const JS_GUESSES = [
  /^TS2339 .* on type '(object|never|readonly any\[\]|(string|number) \||(Readonly<)?\{)/,
  /^TS2353 .* in type '\{/,
  /^TS(2739|2740|2741) /, // a prop or an option with no default is "missing" where it is left out
  // no array is a pair, no style a CSSProperties; a word that is none of a named type's words is a mistake
  /^TS2322 (.*\[\]'|(?!Type '"[^"]*"' is not assignable to type '[A-Z]|.* to type '(IntrinsicAttributes( & [^O'][^']*)?|string|number|boolean)'))/,
  /^TS2345 .*('(readonly )?\w+\[\]'|type '(string|number)' is .* type '(\d|")|'object'|'string \| number'|type 'string' is .* type '(keyof )?[A-Z]\w*')/, // a string in a variable is no longer one of the words it can be
  /^TS2345 Argument of type '[^']*\$\{(any|string|number)\}/, // t(`feat.${id}`), whose id nobody typed
  /^TS2554 Expected 0 arguments/, // a callback whose default does nothing
  /^TS(2362|2363|2365|2556|2810|4104) /, // [name, number] rows, resolve() with nothing
  /^TS2769 |Node(<|'|Builder)/, // TSL, whose types follow a graph written as one chain and no other
  /^TS8\d+ /,
];
export const isGuess = (what) => JS_GUESSES.some((r) => r.test(what));

/** @returns {{ file: string, line: number, what: string, source: string }[]} */
export function parse(output, root) {
  const lines = new Map();
  const sourceOf = (file, n) => {
    if (!lines.has(file)) lines.set(file, readFileSync(join(root, file), 'utf8').split('\n'));
    return (lines.get(file)[n - 1] ?? '').trim();
  };
  const found = [];
  for (const row of output.split('\n')) {
    const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(row);
    if (m) found.push({ file: m[1], line: Number(m[2]), what: `${m[3]} ${m[4]}`, source: sourceOf(m[1], Number(m[2])) });
    else if (/^error TS/.test(row)) throw new Error(row); // the config itself, not a file
  }
  return found;
}

const tsc = (root, config) => new Promise((done, fail) => {
  execFile(process.execPath, [join(APP, 'node_modules/typescript/bin/tsc'), '-p', config, '--pretty', 'false'], { cwd: root, maxBuffer: 64 << 20 }, (e, out, err) => {
    if (e && !out) fail(new Error(err || e.message));
    else done(out);
  });
});

async function check(root) {
  const [strict, loose] = await Promise.all(CONFIGS.map((c) => tsc(root, c).then((out) => parse(out, root))));
  return [
    ...strict.filter((e) => isTs(e.file)),
    ...loose.filter((e) => !isTs(e.file) && !isGuess(e.what)),
  ];
}

/**
 * PURE. What `now` has that `before` had not. A line that moved, or whose neighbours changed, is not new: a file is
 * charged only for more errors of one kind than it had, less those that went from another file with the same line of code.
 */
export function added(before, now) {
  const kind = (e) => `${e.file} ${e.what.split(' ')[0]}`;
  const code = (e) => `${e.what.split(' ')[0]} ${e.source}`;
  const group = (list, key) => Map.groupBy(list, key);
  const old = group(before, kind);
  const cur = group(now, kind);
  const extra = [];
  const gone = [];
  for (const k of new Set([...old.keys(), ...cur.keys()])) {
    const was = [...(old.get(k) ?? [])];
    const left = [];
    for (const e of cur.get(k) ?? []) {
      const i = was.findIndex((o) => o.source === e.source);
      if (i >= 0) was.splice(i, 1);
      else left.push(e);
    }
    // The rest pair off: an old error whose own line was edited.
    const paired = Math.min(was.length, left.length);
    gone.push(...was.slice(paired));
    extra.push(...left.slice(paired));
  }
  for (const g of gone) {
    const i = extra.findIndex((e) => code(e) === code(g));
    if (i >= 0) extra.splice(i, 1);
  }
  return extra;
}

const git = (...args) => execFileSync('git', args, { cwd: APP, encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };

/** The commit to compare with. CI checks out one commit alone: there it is the merge's first parent, or main's tip. */
function baseCommit(ref) {
  if (ref) return git('rev-parse', `${ref}^{commit}`);
  if (process.env.GITHUB_ACTIONS) {
    const parent = process.env.GITHUB_EVENT_NAME === 'pull_request' && /^parent (\w+)$/m.exec(git('cat-file', '-p', 'HEAD'))?.[1];
    git('fetch', '--quiet', '--depth=1', 'origin', parent || 'main');
    return git('rev-parse', 'FETCH_HEAD');
  }
  return tryGit('merge-base', 'HEAD', 'origin/main') ?? git('rev-parse', 'HEAD');
}

/** The same check on `sha`'s source, with this tree's packages and settings, kept for the next run. */
async function checkAt(sha) {
  const settings = [...CONFIGS, 'package-lock.json', 'scripts/dev/types.mjs'].map((f) => readFileSync(join(APP, f)));
  const kept = join(CACHE, `${sha.slice(0, 12)}-${createHash('sha256').update(settings.join('\0')).digest('hex').slice(0, 12)}.json`);
  if (existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8'));
  mkdirSync(CACHE, { recursive: true });
  const root = mkdtempSync(join(CACHE, 'tree-'));
  try {
    execFileSync('tar', ['-x', '-C', root], { input: execFileSync('git', ['archive', `${sha}:frontend`, 'src', 'api'], { cwd: resolve(APP, '..'), maxBuffer: 512 << 20 }) });
    for (const c of CONFIGS) writeFileSync(join(root, c), readFileSync(join(APP, c)));
    symlinkSync(join(APP, 'node_modules'), join(root, 'node_modules'));
    const found = await check(root);
    writeFileSync(kept, JSON.stringify(found));
    return found;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const show = (list) => list.map((e) => `${e.file}:${e.line}  ${e.what.slice(0, 260)}\n    ${e.source.slice(0, 160)}`).join('\n');

if (import.meta.main ?? process.argv[1] === fileURLToPath(import.meta.url)) {
  const [flag, value] = process.argv.slice(2);
  if (flag === '--all') {
    const all = (await check(APP)).filter((e) => !value || `${e.file} ${e.what}`.includes(value));
    console.log(`${show(all)}\n\n${all.length} in all`);
  } else {
    const base = baseCommit(flag === '--base' ? value : null);
    const [before, now] = await Promise.all([checkAt(base), check(APP)]);
    const fresh = added(before, now);
    const js = git('diff', '--name-only', '--diff-filter=A', '-M', base, '--', 'src').split('\n').filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f));
    if (js.length) console.log(`types: new and in JavaScript, where a new file is TypeScript: ${js.map((f) => f.replace('frontend/', '')).join(', ')}`);
    if (fresh.length) {
      console.error(`${show(fresh)}\n\ntypes: ${fresh.length} new since ${base.slice(0, 10)}. Each is a value used as something it is not: fix the code, or its type where the type is wrong.`);
      process.exit(1);
    }
    console.log(`types: nothing new since ${base.slice(0, 10)} (${now.filter((e) => isTs(e.file)).length} in TypeScript, ${now.length} in all)`);
  }
}
