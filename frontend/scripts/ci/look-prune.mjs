#!/usr/bin/env node
/**
 * look-prune.mjs — deletes look sheets (refs/look/<sha>, look.yml's judge job) and First Night takes
 * (refs/first-night/<sha>-take-<n>), two-player pictures (refs/coop/<sha>, coop.yml) and the robot player's
 * (refs/robot/<sha>-<hands>, robot.yml), the changed specs' (refs/specs/<sha>), the picture check's (refs/pictures/<sha>), the phone's (refs/phone/<sha>) and
 * the ones played by hand (refs/by-hand/<pr>) that nothing reads any more.
 *
 * Every look run on a PR and on main pushes about 2 MB of 800 px JPEGs to refs/look/<head sha>, and a ref is never
 * garbage: the repo grows by every sheet forever unless something deletes them. A sheet is read by a session judging
 * its PR (days) and by a session comparing main's look over time (look-judge calibration used two weeks). So a sheet
 * goes once it is older than KEEP_DAYS, except the sheets of main's last KEEP_MAIN look pushes, which stay as the
 * record of where the look stands whatever their age.
 *
 *   node scripts/ci/look-prune.mjs [--apply]     (dry run by default; look-prune.yml runs it with --apply)
 *
 * Reads with the gh CLI (GH_TOKEN). Deleting needs contents: write.
 */
import { execFileSync } from 'node:child_process';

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

function gh(args) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

if (import.meta.main) {
  const apply = process.argv.includes('--apply');
  const repo = process.env.GITHUB_REPOSITORY || 'wowlegend/crafty';
  const refs = ['look', 'first-night', 'coop', 'robot', 'specs', 'pictures', 'by-hand', 'phone'].flatMap((ns) => JSON.parse(gh([`repos/${repo}/git/matching-refs/${ns}`]))
    .filter((r) => r.ref.startsWith(`refs/${ns}/`)));
  const sheets = refs.map((r) => {
    let date = null;
    try { date = JSON.parse(gh([`repos/${repo}/git/commits/${r.object.sha}`])).committer?.date ?? null; } catch { /* stays */ }
    return { ref: r.ref, date };
  });
  const runs = JSON.parse(gh([`repos/${repo}/actions/workflows/look.yml/runs?branch=main&per_page=50`]));
  const keep = (runs.workflow_runs || []).filter((w) => w.event !== 'pull_request').slice(0, KEEP_MAIN).map((w) => w.head_sha);
  const gone = lookRefsToPrune(sheets, keep, Date.now());
  console.log(`look-prune: ${sheets.length} sheets, ${keep.length} kept as main's last look pushes, ${gone.length} older than ${KEEP_DAYS} days${apply ? '' : ' (dry run)'}`);
  for (const ref of gone) {
    console.log(`  ${apply ? 'delete' : 'would delete'} ${ref}`);
    if (apply) gh(['-X', 'DELETE', `repos/${repo}/git/${ref}`]);
  }
}
