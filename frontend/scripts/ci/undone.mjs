#!/usr/bin/env node
/**
 * ARE A BRANCH'S FILES OLDER THAN THE MAIN IT STANDS ON? Such a branch takes out what others landed a moment ago, with no conflict and no red
 * test: its tests are as old as it is. On 31 Dec 2026 #871 was committed that way (the files of 07:20 on the main of 07:41, by a `reset --soft`):
 * the limits of the AI agents and their tests, landed half an hour before, were gone from main under green checks.
 *
 * The sign is two files or more that the branch changes into exactly what they were on main before a landing of the last days. Of the 240 pull requests
 * before that day none had it but #871, with sixteen, and #874, which put it back. Two took one file back, and meant it. To look at the lines
 * instead also stopped who worked on what had landed that day. A branch that means it says so in a commit, on a line of its own:
 * `Takes back #862` (`git revert` writes the like by itself).
 *
 *   node scripts/ci/undone.mjs [main] [head]     origin/main and HEAD: says what would be gone, and ends 1
 */
import { git } from './_gh.mjs';

const DAYS = 4;
const ENOUGH = 2; // files
// Written by the landing scripts themselves, or by npm.
const PATHS = [':/', ':(top,exclude)*.jsonl', ':(top,exclude)*package-lock.json', ':(top,exclude)frontend/vercel.json'];
const RAW = ['-c', 'core.quotePath=false'], HOW = ['--raw', '--no-renames', '--no-abbrev'];
/** A line of git's raw list: { was, is, file }, the two blobs. */
const change = (line) => { const m = /^:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) \w+\t(.+)$/.exec(line); return m && { was: m[1], is: m[2], file: m[3] }; };

/** PURE. The landings that a branch takes out of a file: [{ title, files }]. `changes` of the branch, `landings` of main, the newest first: { title, changes }. */
export function takenBack(changes, landings) {
  const by = new Map();
  for (const { is, file } of changes) {
    const touched = landings.map((l) => ({ title: l.title, was: l.changes.find((c) => c.file === file)?.was })).filter((l) => l.was);
    const back = touched.findIndex((l) => l.was === is);
    if (/^0+$/.test(is) || back < 0) continue; // it deletes the file, or this is new
    for (const { title } of touched.slice(0, back + 1)) by.set(title, [...(by.get(title) ?? []), file]);
  }
  return [...by].map(([title, files]) => ({ title, files }));
}

const few = (list, n, join) => list.slice(0, n).join(join) + (list.length > n ? `${join}and ${list.length - n} more` : '');
const quoted = (s) => `\`${s.replaceAll('`', '\'')}\``; // a title may name a person or a number, and this goes into a comment

/** Null, or why this must not land: { why: a line, more: what to do }. */
export function takesOut(main, head) {
  if (/^(Takes back|This reverts commit) \S/m.test(git('log', '--format=%B', `${main}..${head}`))) return null;
  const base = git('merge-base', main, head);
  const changes = git(...RAW, 'diff', ...HOW, base, head, '--', ...PATHS).split('\n').map(change).filter(Boolean);
  const since = Number(git('log', '-1', '--format=%ct', base)) - DAYS * 86400;
  const landings = git(...RAW, 'log', '--first-parent', '-m', ...HOW, '--format=%x00%s', `--since=${since}`, base, '--', ...PATHS).split('\0').slice(1)
    .map((one) => { const [title, ...lines] = one.split('\n'); return { title, changes: lines.map(change).filter(Boolean) }; });
  const gone = takenBack(changes, landings);
  const files = [...new Set(gone.flatMap((g) => g.files))];
  if (files.length < ENOUGH) return null;
  return {
    why: `has files older than the main it stands on, so it takes out what others landed: ${few(files.map((f) => f.split('/').pop()), 8, ', ')}`,
    more: `${few(gone.map((g) => `- ${quoted(g.title)}: ${few(g.files, 6, ', ')}`), 8, '\n')}\n\nMost likely it was committed from an older copy (a \`reset --soft\` onto a newer main does that), so merging main brings nothing back, and other files `
      + `of it can have lost lines too. Look at \`git diff origin/main...HEAD\`. A file you did not mean to change comes back with \`git checkout origin/main -- ':/${files[0]}'\`; in the others put the lines back. `
      + 'If taking it out is what this branch is for, say so in a commit, on a line of its own: `Takes back #<number>: <why>`. Commit and push',
  };
}

if (import.meta.main) {
  const no = takesOut(process.argv[2] || 'origin/main', process.argv[3] || 'HEAD');
  if (no) {
    console.error(`This branch ${no.why}\n\n${no.more}.`);
    process.exitCode = 1;
  }
}
