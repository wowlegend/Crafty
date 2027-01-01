// lately.mjs: how the last first visits on main went. One visit differs from the next by three times on the same rented Mac, and the Macs differ again: in the last
// two days of 2026 the check was red in nearly every run, each time for another reason, so nobody saw the one thing that was there every time, a longest stop
// that had gone from 1.9 to 3.3 s one morning. What the middle one of the last runs took is the game, and what it shows stays shown.
import { execFileSync } from 'node:child_process';

/** Runs the middle one is taken of, this one among them, and with how few there is no saying: then this one's own word counts. */
const RUNS = 5, FEWEST = 3;

/** PURE. How much of its limit each thing took in the middle run, and of how many runs that is. `runs`: the share each took, the newest first. */
export function middle(runs) {
  const of = runs.slice(0, RUNS), middling = (k) => { const all = of.filter((r) => k in r).map((r) => r[k]).sort((a, b) => a - b); return all[all.length >> 1]; };
  return { of: of.length, share: of.length < FEWEST ? null : Object.fromEntries(Object.keys(of[0]).map((k) => [k, middling(k)])) };
}

/** That of main's last runs, the newest first: each left it beside its pictures (phone.yml, refs/phone/<sha>-visit). None where GitHub does not answer. */
export function lately(who) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), runs = [];
  for (let go = 1; go < 4; go++) try { git('fetch', '--quiet', '--depth=1', 'origin', '+refs/phone/*-visit:refs/phone/*-visit'); break; } catch (e) { console.log(`    main's last visits were not to be had: ${e.message.split('\n')[0]}`); }
  for (const ref of git('for-each-ref', '--sort=-committerdate', '--format=%(refname)', 'refs/phone/*-visit').split('\n').filter(Boolean)) {
    if (runs.length === RUNS - 1) break;
    try { const { main, share } = JSON.parse(git('show', `${ref}:first-visit.json`)); if (main && share?.[who]) runs.push(share[who]); } catch { /* one that was cut off left none */ }
  }
  return runs;
}
