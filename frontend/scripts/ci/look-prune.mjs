#!/usr/bin/env node
/**
 * look-prune.mjs: deletes the logs and pictures that checks leave as refs, once nobody reads them any more. A ref is never garbage: the repository
 * grows by every one for ever unless something deletes them, and GitHub asks to stay under ten gigabytes, past which git slows down for all.
 *
 *   KEEP_DAYS   look sheets (refs/look/<sha>, look.yml), films (refs/lab) and First Night takes: they are held against each other over weeks.
 *               The sheets of main's last KEEP_MAIN look pushes stay whatever their age, as the record of where the look stands.
 *   SEEN_DAYS   what says how one commit did: the robot's log and pictures, the changed specs', the picture check's, the phone's, two players'
 *               and those played by hand. They are read when it went wrong, the same day, and are a gigabyte a day (24 Dec 2026).
 *
 *   node scripts/ci/look-prune.mjs [--apply]     (dry run by default; look-prune.yml runs it with --apply, and the train asks for that once a day)
 *
 * Asks the gh CLI (GH_TOKEN) once, for main's look pushes. Deleting needs contents: write.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEEP_DAYS = 60, SEEN_DAYS = 3, KEEP_MAIN = 10, DAY_MS = 86400000;
const LONG = ['look', 'first-night', 'lab'], SHORT = ['robot', 'specs', 'pictures', 'phone', 'coop', 'by-hand'];

/**
 * PURE. sheets: [{ ref: 'refs/look/<sha>', date: ISO string of the sheet commit }]; keep: head shas of main's last
 * KEEP_MAIN look pushes. Returns the refs to delete: past their days, not kept. One with no readable date stays,
 * since a deletion cannot be undone and it costs only its size.
 */
export function refsToPrune(sheets, keep, now) {
  const kept = new Set(keep.map((sha) => `refs/look/${sha}`));
  return sheets
    .filter(({ ref, date }) => !kept.has(ref) && Date.parse(date) < now - (SHORT.includes(ref.split('/')[1]) ? SEEN_DAYS : KEEP_DAYS) * DAY_MS)
    .map((s) => s.ref);
}

const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();

if (import.meta.main) {
  const apply = process.argv.includes('--apply');
  const repo = process.env.GITHUB_REPOSITORY || 'wowlegend/crafty';
  // The dates come through git, the commits alone, into a repository of their own: a filter stays with the one it is used in.
  // GitHub gives a workflow a thousand API calls an hour, the landing train and the guard live on the same thousand, and
  // there are more pictures than that within days.
  const dir = mkdtempSync(join(tmpdir(), 'look-prune-'));
  sh('git', 'init', '--quiet', '--bare', dir);
  sh('git', '-C', dir, 'remote', 'add', 'origin', sh('git', 'remote', 'get-url', 'origin'));
  sh('git', '-C', dir, 'fetch', '--quiet', '--no-tags', '--filter=tree:0', 'origin', ...[...LONG, ...SHORT].map((ns) => `+refs/${ns}/*:refs/${ns}/*`));
  const sheets = sh('git', '-C', dir, 'for-each-ref', '--format=%(refname) %(committerdate:iso-strict)').split('\n').filter(Boolean).map((l) => {
    const [ref, date] = l.split(' ');
    return { ref, date };
  });
  rmSync(dir, { recursive: true, force: true });
  const runs = JSON.parse(sh('gh', 'api', `repos/${repo}/actions/workflows/look.yml/runs?branch=main&per_page=50`));
  const keep = (runs.workflow_runs || []).filter((w) => w.event !== 'pull_request').slice(0, KEEP_MAIN).map((w) => w.head_sha);
  const gone = refsToPrune(sheets, keep, Date.now());
  console.log(`look-prune: ${sheets.length} refs, ${keep.length} kept as main's last look pushes, ${gone.length} past their days${apply ? '' : ' (dry run)'}`);
  for (const ref of gone) console.log(`  ${apply ? 'delete' : 'would delete'} ${ref}`);
  if (apply) for (let i = 0; i < gone.length; i += 500) sh('git', 'push', '--quiet', 'origin', '--delete', ...gone.slice(i, i + 500));
}
