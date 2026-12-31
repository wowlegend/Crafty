#!/usr/bin/env node
/**
 * robot-players.mjs: several of the robot's players on one machine, side by side (robot.yml, ci.yml), each begun once the one before has the game
 * up: that takes all four cores, and three games starting at once had not started in a minute. Each is a run of tests/robot/run.mjs in a
 * process of its own: a player keeps one core busy, and a rented Linux machine has four. A machine to each took fourteen of
 * the account's twenty for two landings, and the next landings waited for one.
 *   npm run build && node scripts/ci/robot-players.mjs keys touch [--legs "title,first fight"]
 * With SEED set, all but `keys` and `long` play with that number's dice: the same ones every time found nothing the tests had not, and sixty
 * others found two faults in ten minutes. NEW_LAND of them also begin in a land that New World could have made of it, where the first visit's was
 * walked by all nine for weeks; every third time it is one that stopped a robot before (STOPPED_IN). `node tests/robot/run.mjs --hands phone --seed <it> --land new` plays one again.
 * `corners-<area>-<hands>` is a player of the corners of the game (tests/robot/corners/run.mjs), `corners-powers-pad-2of3` of a third of an area.
 * With SHA set, each one's log and pictures go to refs/robot/<SHA>-<player>, also while it plays: a cloud session cannot
 * download artifacts but can fetch refs. Exit 0 when all got through.
 */
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, createWriteStream, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const FRONTEND = fileURLToPath(new URL('../..', import.meta.url));
const SAVES = readdirSync(join(FRONTEND, 'tests/saves')).filter((f) => f.endsWith('.json')).sort();
/** Each player's hands and what it is there for; with no legs of its own, the whole journey. */
const PLAYERS = {
  keys: ['--hands', 'keys'],
  touch: ['--hands', 'touch'],
  phone: ['--hands', 'phone'],
  // On from a world of before the missions.
  save: ['--hands', 'touch', '--save', 'tests/saves/2026-12-20-before-missions.json', '--legs', 'title,death,shrine,bell,mirror,pup,tower,dragon,save and reload'],
  // Long and busy, weighed as it goes.
  long: ['--hands', 'phone', '--legs', 'title,first fight,long haul'],
  // Over a line that cuts every file off halfway once, and with a storage that is full.
  line: ['--hands', 'phone', '--line', 'drops', '--legs', 'title,first fight,first errand,mine and forge,powers'],
  full: ['--hands', 'phone', '--storage', 'full', '--legs', 'title,first fight,death'],
  // Whoever presses anything: on from an old world, another one every time (the newest with no SEED), and in a new one with a thumb.
  wild: ['--hands', 'keys', '--save', `tests/saves/${SAVES[process.env.SEED ? process.env.SEED % SAVES.length : SAVES.length - 1]}`, '--legs', 'title,anything goes,save and reload,new world'],
  mash: ['--hands', 'touch', '--legs', 'title,first fight,anything goes,save and reload'],
};

/** The script and what it is told, for `name`; null for nobody. */
function runOf(name) {
  const [, area, hands, nth, of] = name.match(/^corners-([a-z]+)-(keys|touch|phone|pad)(?:-(\d+)of(\d+))?$/) ?? [];
  if (area) return ['tests/robot/corners/run.mjs', '--area', area, '--hands', hands, ...(nth ? ['--part', `${nth}/${of}`] : [])];
  return PLAYERS[name] ? ['tests/robot/run.mjs', ...PLAYERS[name], ...(legs ? ['--legs', legs] : []), ...(process.env.SEED && !STEADY.includes(name) ? ['--seed', process.env.SEED, ...(NEW_LAND.includes(name) ? ['--land', landOf(process.env.SEED)] : [])] : []), ...(process.env.SHA ? ['--keep-going'] : [])] : null;
}

/** Whose numbers are held against the last run's. */
const STEADY = ['keys', 'long'];
/** Who begins in a land nobody has seen. `touch` goes the whole journey where every player's first visit goes, by other dice. */
const NEW_LAND = ['phone', 'line', 'mash'];
/** Lands a robot once stopped in: every third time it is one of these again. In both, the ore of a cave nobody can see lies behind the wall of the nearest one. */
const STOPPED_IN = ['31957534471', '4991696897'];
const landOf = (seed) => (seed % 3 ? 'new' : STOPPED_IN[(seed / 3) % STOPPED_IN.length]);

const at = process.argv.indexOf('--legs'), legs = at > 0 ? process.argv[at + 1] : null;
const who = process.argv.slice(2).filter((a, i, all) => a !== '--legs' && all[i - 1] !== '--legs');
if (!who.length || who.some((w) => !runOf(w))) { console.error(`which of ${Object.keys(PLAYERS).join(', ')}, or corners-<area>-<hands>?`); process.exit(2); }

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: FRONTEND, encoding: 'utf8' }).trim();
function publish(name, out, log) {
  const ref = `refs/robot/${process.env.SHA}-${name}`;
  const env = { ...process.env, GIT_DIR: join(root, '.git'), GIT_INDEX_FILE: join(tmpdir(), `robot-${name}-index`), GIT_AUTHOR_NAME: 'wowlegend', GIT_COMMITTER_NAME: 'wowlegend', GIT_AUTHOR_EMAIL: '36414223+wowlegend@users.noreply.github.com', GIT_COMMITTER_EMAIL: '36414223+wowlegend@users.noreply.github.com' };
  const git = (...args) => execFileSync('git', args, { cwd: out, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    copyFileSync(log, join(out, 'log.txt')); // a file still being written cannot be added
    git('read-tree', '--empty');
    git('--work-tree=.', 'add', '-A', '-f', '.');
    git('push', '--quiet', '--force', 'origin', `${git('commit-tree', git('write-tree'), '-m', `robot player, ${ref}`)}:${ref}`);
  } catch (e) { console.error(`${name}: not published this time: ${String(e.stderr ?? e.message).trim().split('\n')[0]}`); }
}

let before = Promise.resolve();
const codes = await Promise.all(who.map(async (name) => {
  let up = () => {};
  const turn = before;
  before = new Promise((done) => { up = done; });
  await turn;
  const out = join(FRONTEND, 'robot-out', name), log = join(tmpdir(), `robot-${name}.txt`), to = createWriteStream(log);
  mkdirSync(out, { recursive: true });
  const player = spawn(process.execPath, [...runOf(name), '--out', `robot-out/${name}`], { cwd: FRONTEND, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [player.stdout, player.stderr]) s.pipe(to, { end: false });
  player.stdout.on('data', (said) => { if (/^(ok|STOP|BAD|ODD|KNOWN) /m.test(said)) up(); }); // its first part is over
  const telling = process.env.SHA && setInterval(() => publish(name, out, log), 25_000);
  const code = await new Promise((done) => { player.on('close', done); });
  clearInterval(telling);
  up();
  await new Promise((done) => { to.end(done); });
  if (process.env.SHA) publish(name, out, log);
  console.log(`\n${name}\n${readFileSync(log, 'utf8')}`);
  return code;
}));
process.exit(codes.every((code) => code === 0) ? 0 : 1); // null is one that was killed
