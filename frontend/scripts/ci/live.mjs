/**
 * WHAT IS LIVE, AND WHEN MAIN GOES LIVE NEXT. The game is at crafty.neondrop.gg, where Cloudflare builds the branch `live`. That branch follows
 * main once an hour (`mirror`), and always to a commit that has passed. Two do not wait for their hour: the guard's, which undoes a broken
 * game, and a car with a PR that says so (`land.mjs go --now`).
 *
 * The address before it, crafty-game.vercel.app, stays up and sends players on with their worlds (src/game/newHome.ts). Vercel's free plan
 * holds 10 GB of versions (vercel.com/docs/deployment-storage), 88 MB each, and that was full on 24 Dec 2026: over it Vercel deletes the old
 * ones, all but the last three, and may refuse new ones. So it gets a version, one in three hours at most, only when what it does for players changed (`owes`):
 * how it sends them on, or the whole game while that is paused (public/home.json), and once a day the game for who opens it by an icon. The guard sends one when the one it has is broken. A push to main deploys there only when vercel.json says so in the very commit
 * it ends on. Every car of the train (train.mjs) ends in two commits, one that deploys and one that does not: main is moved to the first and
 * then to the second when Vercel is to have it, and straight to the second when not.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { REPO, api, git, replaced, sh, tryGit } from './_gh.mjs';
import { marked, today } from '../dev/names.mjs';

/** Which address is Crafty's main one, so what "live" means (Kevin, 24 Dec 2026: "Yes, move it"). With `vercel` it is the old one again. */
export const HOME = 'cloudflare';
const SITES = { vercel: 'https://crafty-game.vercel.app/', cloudflare: 'https://crafty.neondrop.gg/' };
export const SITE = SITES[HOME];
const MIN = Number(process.env.LIVE_MINUTE || 60_000); // a rehearsal's is shorter
export const GAP = 180 * MIN;
const ON = 'Goes live from here, when a version is due';
const OFF = 'Not a live version';
const ASKED = 'refs/live/asked'; // the last commit Vercel was asked for
const SERVED = 'refs/live/served'; // what crafty.neondrop.gg served when the train last looked: not every machine may open it

/** PURE. The commit a page of the game was built from, or null: vite.config.js writes it there. */
export const builtFrom = (html) => /<meta name="build" content="([0-9a-f]{7,40})/.exec(html)?.[1] ?? null;

/** The commit an address serves now, or null when it cannot be read. */
async function serves(site) {
  try {
    return builtFrom(await (await fetch(site, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })).text());
  } catch { return null; }
}
/** The commit the main address serves, or null when nothing says so. */
export const liveCommit = async (home = HOME) => (await serves(SITES[home])) ?? (home === 'cloudflare' ? noted() : null);
/** What the train wrote down, or null. It is the message of an empty commit: the token of a workflow may not point a ref at any old commit
 *  of main, one with other workflows than main's now. */
const noted = () => (tryGit('fetch', '--quiet', 'origin', `+${SERVED}:${SERVED}`) === null ? null : tryGit('log', '-1', '--format=%s', SERVED));

/** PURE. The tiers for which a build's first-programs.bin says nothing of what the card is to build first: on a first visit there the world comes seconds
 *  later. The game is played for that list while it is built (scripts/assets/first-programs.mjs), and a build whose play fell over is one all the same. */
export const unlisted = (bytes) => Object.entries(JSON.parse(gunzipSync(bytes)).at).filter(([, programs]) => !programs.length).map(([tier]) => tier);

/** PURE. May a version go live now? `made` are the deployments' times, `refused` when Vercel last said no, `good` whether the
 *  game can be played by the last full suite: a version known not to waits for its repair, two hours at most. `urgent`: this one repairs
 *  the live game, so only a refusal holds it. */
export const room = (books, now = Date.now(), urgent = false) => now >= next(urgent ? { ...books, made: [], good: true } : books);
/** PURE. When that is. */
export const next = ({ made, refused = 0, good = true }) => Math.max(refused + GAP, Math.max(0, ...made) + (good ? GAP : 2 * GAP));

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
  git('commit', '--quiet', '-m', marked(on ? ON : OFF), '--', file());
}
/** PURE. Whether a commit is only the switch. */
export const isSwitch = (subject) => subject === ON || subject === OFF || subject === 'Live: every landing so far'; // its name until 24 Dec 2026

/** End the checked-out commit in the two: { on, off }, one that deploys and one that does not. */
export function pair() {
  setLive(false); // a push that ends where main already is deploys nothing
  setLive(true);
  const on = git('rev-parse', 'HEAD');
  setLive(false);
  return { on, off: git('rev-parse', 'HEAD') };
}

/** PURE. Whether the game can be played by these words of the full suite's verdict (guard.mjs writes them). */
export const playable = (words) => !/broke the game|cannot be played|NOTHING IS TESTED/.test(words);
/** PURE. Whether they were said of every spec. Those of a suite that did not see them all clear nothing: what the one before said stands. */
export const whole = (words) => !/pieces reported|not every spec was judged|tested nothing/.test(words);

const vercel = (sha) => api(`repos/${REPO}/commits/${sha}/status`).statuses.find((s) => s.context === 'Vercel');
/** Move main to a commit that deploys, and wait until Vercel has heard: it builds what main ends on when it looks. */
export function publish(on) {
  git('push', '--quiet', 'origin', `${on}:refs/heads/main`);
  asks(on);
  for (let i = 0; i < 12 && !vercel(on); i++) execFileSync('sleep', [String(MIN / 20_000)]);
}
/** Remember it, so a refusal is seen and tried again. */
export const asks = (sha) => tryGit('push', '--quiet', '--force', 'origin', `${sha}:${ASKED}`);

/** Whether players at an address have a commit or are about to: it is in what the page serves, or in the version last asked for there,
 *  which can still be on its way. True when the page does not say. */
export async function met(sha, home = 'vercel') {
  const live = await liveCommit(home), asked = home === 'vercel' ? ASKED : MIRROR;
  tryGit('fetch', '--quiet', 'origin', `+${asked}:refs/live/met`);
  return !live || [live, tryGit('rev-parse', '-q', '--verify', 'refs/live/met')].filter(Boolean).map((at) => today(at)).some((at) => tryGit('merge-base', '--is-ancestor', sha, at) !== null);
}

/** PURE. Whether Vercel did not make a version, by what it says of it: it refused, or it has been at it for longer than any build
 *  takes, as with one that it holds back without a word. */
export const refusal = (said, now = Date.now()) => ['failure', 'error'].includes(said?.state) || (said?.state === 'pending' && now - Date.parse(said.updated_at) > 15 * MIN);

/** What `room` asks, from GitHub: Vercel's deployments, its last word on a version that asked, and the full suite's. */
export function ledger() {
  const all = api(`repos/${REPO}/deployments?per_page=100`);
  const asked = (tryGit('ls-remote', 'origin', ASKED) || '').split('\t')[0];
  const said = asked && vercel(asked);
  const refused = refusal(said) ? Date.parse(said.updated_at) : 0;
  let good = true;
  for (const r of api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&status=completed&per_page=20`).workflow_runs) {
    // By what the guard said and not by what GitHub calls the run: one with a machine that ran into its time limit is `cancelled` too.
    const verdict = !replaced(r) && api(`repos/${REPO}/commits/${r.head_sha}/status`).statuses.find((s) => s.context === 'full suite');
    if (!verdict) continue;
    good = playable(verdict.description);
    if (!good || whole(verdict.description)) break;
  }
  // One whose build failed is listed too, but no player has it: what it was to bring is still owed.
  const last = today(all.find((d) => !refusal(d.sha === asked ? said : vercel(d.sha)))?.sha);
  const heard = !!said || all.some((d) => d.sha === asked); // Vercel missed one it was asked for on 24 Dec 2026, and said nothing
  return { made: all.map((d) => Date.parse(d.created_at)), last, asked, heard, refused, why: refused ? said.description : '', good };
}

/** All that `npm run build` makes a player's game of. */
const GAME = ['src', 'public', 'api', 'index.html', 'package.json', 'package-lock.json', 'vite.config.js', 'tailwind.config.cjs', 'postcss.config.cjs', 'scripts/assets/first-programs.mjs'].map((f) => `:/frontend/${f}`);
const served = (sha) => (tryGit('show', `${sha}:frontend/vercel.json`) || '').replace(SWITCH, '');
const differ = (a, b, files) => tryGit('diff', '--quiet', a, b, '--', ...files, ':(exclude,top)frontend/src/**/*.test.*') === null;
/** What the old address still does for a player: send them on. */
const HANDS_OVER = [':/frontend/src/game/newHome.ts'];
/** Whether players stay at the old address: it is the main one, or the hand-over is paused (public/home.json, src/game/newHome.ts). */
const stay = (sha, home) => home === 'vercel' || !/"open":\s*true/.test(tryGit('show', `${sha}:frontend/public/home.json`) || '');
/** An icon on a home screen is not sent on (newHome.ts moveHome): its game is no more than a day behind. */
const DAY = 24 * 3600, made = (sha) => Number(tryGit('log', '-1', '--format=%ct', sha));
/** Whether Vercel is to have `sha` after `last`: when a player there would get anything new from it, or get it in another way (vercel.json's headers). */
export const owes = (last, sha, home = HOME) => !last || served(last) !== served(sha) || differ(last, sha, stay(sha, home) || made(sha) - made(last) > DAY ? GAME : HANDS_OVER);

/** PURE. The landing that a commit of the guard's takes back, in its own words, or undefined. */
export const takesBack = (subject) => /^Revert (\S+): it broke the game on main$/.exec(subject)?.[1];

/** The branch Cloudflare builds crafty.neondrop.gg from (wrangler.jsonc). It counts building: 3000 minutes a month on the free plan, 6000
 *  on the paid one and money past them, and a version takes about two. So it gets one an hour, only when that changes what it serves,
 *  and each has passed. Only what mends the live game does not wait for its hour. */
const MIRROR = 'refs/heads/live';
const MIRROR_GAP = 60 * MIN;
const WORKER = [':/wrangler.jsonc', ':/frontend/cloud', ':/frontend/scripts/cloud/bundle.mjs'];
/** When the branch came to `was`: that commit can have waited on main for its hour. GitHub is asked only when the answer can matter. */
function moved(was, now) {
  const made = Number(tryGit('log', '-1', '--format=%ct', was)) * 1000;
  if (now - made < MIRROR_GAP) return made;
  try { return Date.parse(api(`repos/${REPO}/activity?ref=${MIRROR}&per_page=1`)[0]?.timestamp) || made; } catch { return now; } // GitHub would not say: asked again
}
/** What crafty.neondrop.gg was last asked for and when, and when its next turn comes. */
export function turn() {
  const asked = given();
  if (!asked) return { asked: null, at: 0, next: 0 };
  let at = Number(tryGit('log', '-1', '--format=%ct', asked)) * 1000;
  try { at = Date.parse(api(`repos/${REPO}/activity?ref=${MIRROR}&per_page=1`)[0].timestamp) || at; } catch { /* the commit's own time, then */ }
  return { asked, at, next: at + MIRROR_GAP };
}
/** PURE. How a version asked for `since` ago stands, by whether the page has it: Cloudflare takes some four minutes, and says nothing here
 *  of a build that failed or that it never began. */
export const standing = (has, since) => (has ? 'served' : since < 15 * MIN ? 'building' : 'missing');
let missing = ''; // the version that was last said not to have come
/** Look at what crafty.neondrop.gg serves and write it down for whoever cannot open it. True while its last version may still come. */
export async function watch(log) {
  const page = await serves(SITES.cloudflare);
  if (!page) { log('crafty.neondrop.gg does not say which commit it serves'); return false; }
  if (noted() !== page) {
    const note = git('commit-tree', git('hash-object', '-t', 'tree', '/dev/null'), '-m', page);
    if (tryGit('push', '--quiet', '--force', 'origin', `${note}:${SERVED}`) !== null) log(`crafty.neondrop.gg serves ${page.slice(0, 10)}`);
  }
  const { asked, at } = turn();
  if (!asked) return false;
  const how = standing(tryGit('merge-base', '--is-ancestor', asked, page) !== null || !differ(page, asked, [...GAME, ...WORKER]), Date.now() - at);
  if (how === 'missing' && missing !== asked) {
    missing = asked;
    log(`crafty.neondrop.gg still serves ${page.slice(0, 10)}: Cloudflare has not built ${asked.slice(0, 10)}, asked for at ${new Date(at).toISOString().slice(11, 16)}`);
  }
  return how === 'building';
}

/** Whether a word on main is on its way that crafty.neondrop.gg can wait for: a full suite's, or the guard's on one that ended red, which it is
 *  called to before that suite ends. Nothing starts the train again when the guard has spoken. */
function judging() {
  try { return ['full.yml', 'guard.yml'].some((w) => api(`repos/${REPO}/actions/workflows/${w}/runs?branch=main&per_page=5`).workflow_runs.some((r) => r.status !== 'completed')); } catch { return false; }
}
/** Whether what comes after `was` up to `sha` takes back a broken landing that `was` has. One without a pull request goes by its commit. */
function mends(was, sha) {
  const words = (tryGit('log', '--format=%s', `${was}..${sha}`) || '').split('\n');
  return words.map(takesBack).some((it) => it && (it.startsWith('#') ? !words.some((w) => w.startsWith(`Land ${it}:`)) : tryGit('merge-base', '--is-ancestor', it, was) !== null));
}
/** Point the branch, which stood at `was`, at a commit. True when it went; never throws: what did not go after so many tries is said. */
function give(sha, was, log, tries = 3) {
  for (let i = 1; ; i++) try {
    // By force, since what comes does not always go on from what is there: a main whose history was written anew, the game of before. And only
    // over what was seen there, so that when the train and the guard push at once the later version is not lost.
    git('push', '--quiet', `--force-with-lease=${MIRROR}:${was}`, 'origin', `${sha}:${MIRROR}`);
    log(`${sha.slice(0, 10)} goes to crafty.neondrop.gg`);
    return true;
  } catch (e) {
    const said = String(e.stderr || e.message).trim().split('\n').map((l) => l.trim());
    if (i < tries && !said.some((l) => l.includes('stale info'))) { execFileSync('sleep', [String((2 ** i * MIN) / 60_000)]); continue; }
    log(`${sha.slice(0, 10)} DID NOT GO to crafty.neondrop.gg: ${said.find((l) => /^(!|fatal|error)/.test(l)) ?? said[0]}`);
    return false;
  }
}
const tell = (input, ...args) => sh('git', args, { input, stdio: ['pipe', 'pipe', 'pipe'] });
/** A tree with `entry` ("100644 blob <id>", "040000 tree <id>") at a path, in place of what it has there; without one, with nothing there. */
function withEntry(tree, path, entry) {
  const [name, ...below] = path.split('/'), all = tree ? git('ls-tree', '-z', '--full-tree', tree).split('\0').filter(Boolean) : [];
  const old = all.find((l) => l.endsWith(`\t${name}`)), now = below.length ? `040000 tree ${withEntry(old?.split(/[ \t]/)[2], below.join('/'), entry)}` : entry;
  return tell([...all.filter((l) => l !== old), ...(now ? [`${now}\t${name}`] : [])].map((l) => `${l}\0`).join(''), 'mktree', '-z');
}
/** The commit crafty.neondrop.gg was last given, or null. */
export const given = () => {
  tryGit('fetch', '--quiet', 'origin', `+${MIRROR}:refs/live/mirror`); // GitHub would not say: what this clone saw last, and give() writes over nothing else
  return tryGit('rev-parse', '-q', '--verify', 'refs/live/mirror');
};
/** What a commit says of itself that gave players an earlier game again (stepBack), or undefined. */
export const steppedBack = (sha) => /^The game of \w+ again/.exec(tryGit('log', '-1', '--format=%s', sha) || '')?.[0];
const SERVER = 'wrangler.jsonc', SWITCHES = /"vars":\s*\{[^}]*\}/;
const server = (sha) => tryGit('show', `${sha}:${SERVER}`) || '';
/** Give players the game of `good`, an earlier commit of main, in place of `was`, which cannot be played and which nobody could mend on main. Null when
 *  it went, or why it did not. Main goes out again by its hour, once a suite or the guard calls it good.
 *  - It says the date that game had (vite.config.js buildMark): by a new one it would pass for the newest, open the worlds that the broken one saved and
 *    lose what it does not know of them (src/game/newerSave.ts). The commit itself is of now, since moved() and turn() go by that.
 *  - Its server lets nobody into the open worlds or a village: the leader of a world is built from src/ too, and an older one drops what it does not know of a world
 *    that a newer one saved. What else somebody switched since stays switched, the old address sending players here with it.
 *  - A server that is another one by now is not taken back by a machine: what it keeps can have another shape, and Cloudflare takes no older set of its stores. */
export function stepBack(good, was, log) {
  try {
    git('fetch', '--quiet', 'origin', 'main');
    if (server(good).replace(SWITCHES, '') !== server(was).replace(SWITCHES, '') || differ(good, was, WORKER.slice(1))) return 'its server has changed since the last good one, which only a person may take back';
    if (!(tryGit('show', `${good}:frontend/vite.config.js`) || '').includes('key=Dated')) return 'the last good one would pass for the newest, and lose what the broken one saved';
    const on = (path) => git('ls-tree', '--full-tree', 'origin/main', path).split('\t')[0];
    const [now] = SWITCHES.exec(server('origin/main')) ?? [];
    let tree = git('rev-parse', `${good}^{tree}`);
    // A workflow's token may give a ref no files with other workflows than main has now.
    for (const path of ['.github/workflows', 'frontend/public/home.json']) tree = withEntry(tree, path, on(path));
    if (now) tree = withEntry(tree, SERVER, `100644 blob ${tell(`${server(good).replace(SWITCHES, () => now.replace(/("(?:OPEN_WORLDS|AGENTS|VILLAGES)":\s*)"[^"]*"/g, '$1"no"'))}\n`, 'hash-object', '-w', '--stdin')}`);
    const words = marked(`The game of ${good.slice(0, 10)} again, until main's can be played\n\nDated: ${git('log', '-1', '--format=%cI', good)}`);
    // Nobody asks for it again before the next full suite ends (guard.mjs), so a bad moment is given four minutes to pass.
    return give(git('commit-tree', tree, '-p', good, '-m', words), was, log, 8) ? null : 'GitHub did not take the one before it';
  } catch (e) {
    const why = String(e.stderr || e.message).trim().split('\n').pop();
    log(`crafty.neondrop.gg keeps a game that cannot be played: ${why}`);
    return why;
  }
}
/** Bring crafty.neondrop.gg to `sha`, a commit of main, when it is its turn. True while it still waits: for its hour, or with `good` false,
 *  when the game there is known to be broken, for a full suite or the guard, who may call it good. What takes a landing back waits for neither, nor does one
 *  that is `urgent`. What did not go is asked for again the next time. */
export function mirror(sha, log, { good = true, now = Date.now(), urgent = false } = {}) {
  const was = given() || '';
  if (was) {
    // It can have a later one: the guard's, while the train still had the main of before.
    if (tryGit('merge-base', '--is-ancestor', sha, was) !== null || !differ(was, sha, [...GAME, ...WORKER])) return false;
    if (!urgent && !mends(was, sha)) {
      if (now - moved(was, now) < MIRROR_GAP) return true;
      if (!good) return judging();
    }
  }
  give(sha, was, log);
  return false;
}
