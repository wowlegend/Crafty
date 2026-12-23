#!/usr/bin/env node
/**
 * opsec-scan.mjs — this repo is PUBLIC. Refuse to publish an operator's machine or identity.
 *
 * WHY A GATE AND NOT A RULE. The trigger that produced this was not a person making a mistake: a
 * third-party statusline tool (`vibe-island`) rewrote `.claude/settings.json` and injected
 * `/Users/<user>/.vibe-island/bin/...` into a TRACKED file, unprompted. Its own wrapper says
 * "auto-generated, do not edit", so it will do it again the next time it runs. A convention cannot stop a
 * tool that edits your config while you are not looking; only something in the commit path can.
 *
 * WHAT IT REFUSES, and why each is scoped the way it is:
 *   HOME PATHS   — `/Users/<name>/` or `/home/<name>/` publishes the operator's username and directory
 *                  layout. The repo's own path is NOT exempt: it is the same disclosure. No file has an
 *                  allowance (no per-file ledger, no `--write` freezing what the tree holds): an allowed
 *                  file is where the next leak would pass unseen.
 *   WORDS        — the few that `BLOCKED_WORDS` holds, as hashes.
 *   SECRETS      — the shapes that are catastrophic rather than embarrassing.
 *   ATTRIBUTION  — agent footers the estate forbids in git history.
 * Deliberately NOT refused: the operator's FIRST NAME. It appears in ~196 files as design attribution
 * ("Kevin-tunable") and is not sensitive; a gate that fires on it would be noise, and noise is how a gate
 * gets bypassed. Scoping a gate to what is actually dangerous is what keeps it enforceable.
 *
 * FAIL-CLOSED, on purpose (R5): it guards a PUBLISH boundary. An escape here is not recoverable by a
 * later fix — git history is permanent on a public remote, force-push does not erase it, and only a
 * support request plus deleting every fork truly does.
 *
 * SCOPE, stated because a gate's label is a claim (R9): it reads the files STAGED for commit (or, with
 * --all, every tracked file). It says NOTHING about history already pushed, about untracked files, or
 * about what a third-party bot publishes on your behalf — Vercel's PR comment embeds the team slug and
 * project id, and that is outside this repo's control.
 *
 * Exit: 0 = scanned and clean, or an empty stage SKIPPED · 1 = scanned and found something · 3 = COULD NOT SCAN
 * (control failure: no git, or --all found no tracked text file).
 *
 * Mutation-Proof: disabling the home-path rule's regex, and separately widening its negative lookahead
 * to exempt an ordinary username, each turned 4 assertions RED in tests/scripts/opsec-scan.test.js
 * (both home-path rows, the in-comment row, and the BLOCK verdict). Proven live both directions on a
 * staged canary: a file containing a home path and a file containing a ghp_ token each exited 1, and
 * the same file with a relative path exited 0.
 */
import { execSync } from 'node:child_process';
import { createHash, scryptSync } from 'node:crypto';
import { readFileSync, lstatSync, readlinkSync } from 'node:fs';
import { resolve } from 'node:path';

/** Words this repo never publishes, kept as hashes so that the file does not say them. A quick hash lets one word in four thousand through to
 *  the slow one, or a scan of every word in the tree would take minutes. `node scripts/ci/opsec-scan.mjs --hash < file` prints the row of a word. */
const SALT = '0cf4c6c97709a9be58c8214c42e5d1dd';
const quick = (word) => createHash('sha256').update(SALT + word).digest().readUInt16BE(0) >> 4;
const slow = (word) => scryptSync(word, SALT, 32, { N: 2 ** 14, r: 8, p: 1 }).toString('hex');
export const hashWord = (word) => { const w = word.trim().toLowerCase(); return [quick(w), slow(w)]; };
const BLOCKED_WORDS = [[286, '527e977ce8966d69afda866ef75072b4448924ea5f8beacca2ba9de1328cf3fc']];

/** The rule that refuses the words of `rows`: whole words in any case, also as part of a longer name with a hyphen or an underscore. */
export function wordRule(rows) {
  const known = new Map();
  return {
    id: 'blocked-word',
    severity: 'BLOCK',
    re: /[A-Za-z]+/g,
    is(match) {
      const word = match.toLowerCase();
      if (!known.has(word)) {
        const q = quick(word), near = rows.filter((row) => row[0] === q);
        known.set(word, near.length > 0 && near.some((row) => row[1] === slow(word)));
      }
      return known.get(word);
    },
    why: 'a word this repo never publishes; it is not printed here, since this log is public too',
    fix: 'say it another way',
  };
}

export const RULES = [
  wordRule(BLOCKED_WORDS),
  {
    id: 'home-path',
    severity: 'BLOCK',
    // A username after /Users/ or /home/. `git` and `runner` are CI-owned, not an operator's machine.
    re: /\/(?:Users|home)\/(?!runner\b|git\b)[A-Za-z0-9._-]+\//g,
    why: 'publishes the operator username and home-directory layout on a PUBLIC repo',
    fix: 'use a relative path, $HOME, or ${CLAUDE_PROJECT_DIR}; machine-specific config belongs in .claude/settings.local.json',
  },
  {
    id: 'secret',
    severity: 'BLOCK',
    re: /(\bsk-[A-Za-z0-9_-]{20,}|\bsk_[a-f0-9]{40,}|\bhf_[A-Za-z0-9]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/g,
    why: 'looks like a live credential — the one class where a public leak is unrecoverable',
    fix: 'remove it, ROTATE the credential (assume it is compromised the moment it is pushed), and keep it out of the tree entirely',
  },
  {
    id: 'agent-attribution',
    severity: 'BLOCK',
    // ANCHORED TO LINE START, because a git trailer is line-initial and PROSE ABOUT the rule never is.
    // Unanchored, this fired on all six places the repo DOCUMENTS the ban (`NO "Co-Authored-By: Claude"
    // footer.`) and on zero real attributions — reporting a violation by the people obeying it, which is
    // the classic anchored-to-prose defect. Matching the trailer's SHAPE, not its token, is the fix.
    re: /^(?:Co-Authored-By:\s*Claude|Claude-Session:|Generated with \[Claude)|noreply@anthropic\.com/gm,
    why: 'agent attribution in a tracked file; this estate keeps it out of git history',
    fix: 'delete the line',
  },
];

/**
 * The paths a scan must never flag: this file (it CONTAINS the patterns, so it would report itself — R6),
 * and the one local-override file that is supposed to hold machine-specific values.
 * Gated by the selftest so a third entry cannot be added quietly.
 */
export const EXEMPT = [
  'frontend/scripts/ci/opsec-scan.mjs', // contains the patterns, so it reports itself
  'frontend/tests/scripts/opsec-scan.test.js', // its FIXTURES are synthetic instances of each pattern
  '.claude/settings.local.json', // the designated home for machine-specific values
];

/** PURE. Scan one file's text; returns findings. Comments are NOT stripped — a home path in a comment
 *  is published exactly as loudly as one in code. */
export function scanText(text, file, rules = RULES) {
  const out = [];
  for (const rule of rules) {
    rule.re.lastIndex = 0;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const re = new RegExp(rule.re.source, rule.re.flags);
      let m;
      while ((m = re.exec(lines[i])) !== null) {
        if (rule.is && !rule.is(m[0])) continue;
        out.push({ file, line: i + 1, rule: rule.id, severity: rule.severity, match: rule.is ? '(not shown)' : m[0].slice(0, 60), why: rule.why, fix: rule.fix });
      }
    }
  }
  return out;
}

/**
 * What a tracked path PUBLISHES, as text: a symlink's TARGET STRING (that is what git stores and GitHub shows),
 * a regular file's text, or null (a directory, a missing path, a binary, a file over 2,000,000 bytes).
 *
 * `lstat`, never `stat`. The CLI used to `existsSync` then `statSync`, which FOLLOW a link: a committed link to an
 * operator home path whose target was absent or a directory was skipped outright, and a link to a file was
 * scanned as that FILE's text — so the then-symlinked `CLAUDE.md` carried 3 findings that were its target's, while the
 * string it actually publishes was never read.
 */
export function readForScan(absPath) {
  let st;
  try {
    st = lstatSync(absPath);
  } catch {
    return null;
  }
  if (st.isSymbolicLink()) {
    try {
      return readlinkSync(absPath);
    } catch {
      return null;
    }
  }
  if (!st.isFile() || st.size > 2_000_000) return null; // directories; binaries/large blobs (baseline PNGs)
  let text;
  try {
    text = readFileSync(absPath, 'utf8');
  } catch {
    return null;
  }
  return text.includes('\u0000') ? null : text; // binary
}

function gitFiles(all) {
  const cmd = all ? 'git ls-files' : 'git diff --cached --name-only --diff-filter=ACMR';
  return execSync(cmd, { encoding: 'utf8', cwd: REPO }).split('\n').map((s) => s.trim()).filter(Boolean);
}

export const REPO = resolve(/[\\/]frontend/.test(process.cwd()) ? '..' : '.');

/** The verdict, separated from I/O so the selftest can drive it. `all`: the scan read every tracked file. */
export function verdict(findings, scanned, { all = false } = {}) {
  // R3a — the zero-guard EXITS. "0 findings" and "scanned nothing" are the same reading from outside,
  // and only one of them is good news. A staged-file scan with an empty stage is legitimately empty, so
  // that case is reported as SKIPPED rather than as a pass. Under --all, which the commit, the push and CI run,
  // 0 tracked text files means the scan read nothing it was meant to, so it cannot pass.
  if (scanned === 0 && all) {
    return { code: 3, line: 'opsec-scan: COULD NOT SCAN — --all found 0 tracked text files, so nothing was checked' };
  }
  if (scanned === 0) {
    return { code: 0, skipped: true, line: 'opsec-scan: 0 files staged — nothing to scan (SKIPPED, not a pass)' };
  }
  const blocks = findings.filter((f) => f.severity === 'BLOCK');
  const head = `opsec-scan: ${scanned} file(s) scanned, ${findings.length} finding(s)`;
  if (blocks.length === 0) return { code: 0, line: `${head}\n✓ opsec-scan: clean` };
  const body = blocks
    .map((f) => `  ✖ ${f.file}:${f.line}  [${f.rule}]  ${f.match}\n      ${f.why}\n      fix: ${f.fix}`)
    .join('\n');
  return { code: 1, line: `${head}\n${body}\n\nThis repo is PUBLIC. A push is not reversible: force-push does NOT erase history on GitHub.` };
}

if (import.meta.main && process.argv.includes('--hash')) {
  console.log(JSON.stringify(hashWord(readFileSync(0, 'utf8'))));
} else if (import.meta.main) {
  const all = process.argv.includes('--all');
  let files;
  try {
    files = gitFiles(all);
  } catch {
    console.error('opsec-scan: COULD NOT SCAN — git not available or not a repo');
    process.exit(3);
  }
  const findings = [];
  let scanned = 0;
  for (const f of files) {
    if (EXEMPT.includes(f)) continue;
    const text = readForScan(resolve(REPO, f));
    if (text === null) continue;
    scanned += 1;
    findings.push(...scanText(text, f));
  }
  const v = verdict(findings, scanned, { all });
  console.log(v.line);
  process.exit(v.code);
}
