/**
 * WHAT IS LIVE, AND WHEN MAIN GOES LIVE NEXT. Vercel's free plan makes 100 deployments in 24 hours, for the whole account, and
 * counts one it cancels or skips. With a deployment per landing they were gone by noon on 23 Dec 2026. Room comes back one at
 * a time, about every fourteen minutes (a hundredth of a day: 11:19:52 taken, six refused, 11:34:32 taken again).
 *
 * So a push to main deploys only when vercel.json says so in that very commit. The train (train.mjs) switches it on in one car
 * at most every twenty minutes, which carries every landing since the last: slower than room comes back, so some gathers for
 * the guard, which undoes a broken game at once.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, api, git, tryGit } from './_gh.mjs';

export const SITE = 'https://crafty-game.vercel.app/';
const MIN = Number(process.env.LIVE_MINUTE || 60_000); // a rehearsal's is shorter
const GAP = 20 * MIN;
const ON = 'Live: every landing so far';
const OFF = 'Not a live version';

/** PURE. The commit a page of the game was built from, or null: vite.config.js writes it there. */
export const builtFrom = (html) => /<meta name="build" content="([0-9a-f]{7,40})/.exec(html)?.[1] ?? null;

/** The commit the live address serves now, or null when it cannot be read. */
export async function liveCommit() {
  try {
    return builtFrom(await (await fetch(SITE, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })).text());
  } catch { return null; }
}

/** PURE. May a version go live now? `made` are the deployments' times, `refused` when Vercel last said no, `good` whether the
 *  game can be played by the last full suite: a version known not to waits for its repair, an hour at most. */
export function room({ made, refused = 0, good = true }, now = Date.now()) {
  return now - refused >= GAP && now - Math.max(0, ...made) >= (good ? GAP : 60 * MIN);
}

const file = () => join(git('rev-parse', '--show-toplevel'), 'frontend/vercel.json');
const SWITCH = /("main": )(true|false)/;
/** Whether a push of this commit to main deploys. */
export const goesLive = (sha) => SWITCH.exec(tryGit('show', `${sha}:frontend/vercel.json`) || '')?.[2] === 'true';

/** Make the checked-out commit one that deploys, or one that does not. Commits when that changes something. */
export function setLive(on) {
  const text = readFileSync(file(), 'utf8');
  const next = text.replace(SWITCH, `$1${on}`);
  if (next === text) return;
  writeFileSync(file(), next);
  git('commit', '--quiet', '-m', on ? ON : OFF, '--', file());
}
/** PURE. Whether a commit is only the switch. */
export const isSwitch = (subject) => subject === ON || subject === OFF;

/** What `room` asks, from GitHub: Vercel's deployments, its last word on a version that asked, and the full suite's. */
export function ledger() {
  const all = api(`repos/${REPO}/deployments?per_page=100`);
  const said = (sha, context) => api(`repos/${REPO}/commits/${sha}/status`).statuses.find((s) => s.context === context);
  const asked = tryGit('log', '-1', '--format=%H', '--fixed-strings', `--grep=${ON}`, 'origin/main');
  const vercel = asked && said(asked, 'Vercel');
  const refused = vercel?.state === 'failure' && /rate limited/i.test(vercel.description) ? Date.parse(vercel.updated_at) : 0;
  let good = true;
  for (const r of api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&status=completed&per_page=20`).workflow_runs) {
    const verdict = r.conclusion !== 'cancelled' && said(r.head_sha, 'full suite');
    if (verdict) { good = !/broke the game|NOTHING IS TESTED/.test(verdict.description); break; }
  }
  return { made: all.map((d) => Date.parse(d.created_at)), last: all[0]?.sha, refused, good };
}

const GAME = ['src', 'public', 'api', 'index.html', 'package.json', 'package-lock.json', 'vite.config.js'].map((f) => `:/frontend/${f}`);
/** Whether a player would get anything new from `sha` that `last` does not have. */
export const owes = (last, sha) => !last || tryGit('diff', '--quiet', last, sha, '--', ...GAME, ':(exclude,top)frontend/src/**/*.test.*') === null;
