#!/usr/bin/env node
/**
 * look-prune.mjs — deletes look sheets (refs/look/<sha>, look.yml) and First Night takes
 * (refs/first-night/<sha>-take-<n>), two-player pictures (refs/coop/<sha>, coop.yml) and the robot player's
 * (refs/robot/<sha>-<hands>, robot.yml), the changed specs' (refs/specs/<sha>), the picture check's (refs/pictures/<sha>-<third>), the phone's (refs/phone/<sha>), films (refs/lab/<day>-<sha>-film, film.yml) and
 * the ones played by hand (refs/by-hand/<pr>) that nothing reads any more.
 *
 * Every look run on a PR and on main pushes about 2 MB of 800 px JPEGs to refs/look/<head sha>, and a ref is never
 * garbage: the repo grows by every sheet forever unless something deletes them. A sheet is read by a session judging
 * its PR (days) and by a session comparing main's look over time. So a sheet
 * goes once it is older than KEEP_DAYS, except the sheets of main's last KEEP_MAIN look pushes, which stay as the
 * record of where the look stands whatever their age.
 *
 *   node scripts/ci/look-prune.mjs [--apply]     (dry run by default; look-prune.yml runs it with --apply)
 *
 * Asks the gh CLI (GH_TOKEN) once, for main's look pushes. Deleting needs contents: write.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const KEEP_DAYS = 60;
export const KEEP_MAIN = 10;
const DAY_MS = 86400000;

/**
 * PURE. sheets: [{ ref: 'refs/look/<sha>', date: ISO string of the sheet commit }]; keep: head shas of main's last
 * KEEP_MAIN look pushes. Returns the refs to delete: older than `days`, not kept. A sheet with no readable date stays,
 * since a deletion cannot be undone and a sheet costs only its size.
 */
export function lookRefsToPrune(sheets, keep, now, days = KEEP_DAYS) {
  const kept = new Set(keep);
  const cutoff = now - days * DAY_MS;
  return sheets
    .filter((s) => {
      const sha = s.ref.replace(/^refs\/look\//, '');
      const t = Date.parse(s.date);
      return !kept.has(sha) && t < cutoff; // NaN, an unreadable date, compares false: kept
    })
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
  sh('git', '-C', dir, 'fetch', '--quiet', '--no-tags', '--filter=tree:0', 'origin', ...['look', 'first-night', 'coop', 'robot', 'specs', 'pictures', 'by-hand', 'phone', 'lab'].map((ns) => `+refs/${ns}/*:refs/${ns}/*`));
  const sheets = sh('git', '-C', dir, 'for-each-ref', '--format=%(refname) %(committerdate:iso-strict)').split('\n').filter(Boolean).map((l) => {
    const [ref, date] = l.split(' ');
    return { ref, date };
  });
  rmSync(dir, { recursive: true, force: true });
  const runs = JSON.parse(sh('gh', 'api', `repos/${repo}/actions/workflows/look.yml/runs?branch=main&per_page=50`));
  const keep = (runs.workflow_runs || []).filter((w) => w.event !== 'pull_request').slice(0, KEEP_MAIN).map((w) => w.head_sha);
  const gone = lookRefsToPrune(sheets, keep, Date.now());
  console.log(`look-prune: ${sheets.length} sheets, ${keep.length} kept as main's last look pushes, ${gone.length} older than ${KEEP_DAYS} days${apply ? '' : ' (dry run)'}`);
  for (const ref of gone) console.log(`  ${apply ? 'delete' : 'would delete'} ${ref}`);
  if (apply) for (let i = 0; i < gone.length; i += 500) sh('git', 'push', '--quiet', 'origin', '--delete', ...gone.slice(i, i + 500));
}
