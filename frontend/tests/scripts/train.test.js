// The train itself, in a repository of its own (_rehearsal.js), with minutes of a few milliseconds.
import { expect, it, onTestFinished } from 'vitest';
import { buildMark } from '../../vite.config.js';
import { rehearsal } from './_rehearsal.js';

/** A main that both addresses serve, whose build can be given a date (buildMark). */
function served(files) {
  const main = rehearsal({ 'vite.config.js': 'key=Dated', ...files });
  onTestFinished(main.close);
  main.has('refs/heads/live');
  main.has('refs/live/asked');
  return main;
}
const given = (main) => main.second().map((sha) => main.git('show', `${sha}:frontend/src/game.txt`));
/** When the game of a commit was made, by the page that is built from it. */
const dated = (main, sha) => { main.git('checkout', '-q', '--force', '--detach', sha); return buildMark(main.git('rev-parse', '--show-toplevel')).transformIndexHtml()[0].attrs.content.split(' ')[1]; };

it('brings an evening\'s last landing to crafty.neondrop.gg once its hour is over, though nothing lands after it, and only once', () => {
  const main = served({ 'src/game.txt': 'old' });
  main.land(11, { 'src/game.txt': 'new' });
  main.has('refs/live/asked'); // Vercel has it, and is owed nothing
  main.train(80);
  expect(given(main)).toEqual(['old', 'new']);
  main.train(80);
  expect(given(main)).toEqual(['old', 'new']);
}, 90_000);

it('gives crafty.neondrop.gg no game known to be broken, whatever Vercel is given', () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays' });
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push' }); // the guard may not take a workflow back
  expect(main.suite().says).toMatch(/^#11 broke the game.*not reverted/);
  main.train(10);
  expect(given(main)).toEqual(['plays']);
}, 90_000);

it('gives players the last good game again when they have a broken one that the guard cannot take back, and main once that is mended', async () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays', '../wrangler.jsonc': '{ "name": "crafty", "vars": { "OPEN_WORLDS": "yes" } }', 'public/home.json': '{ "open": true }' });
  const good = main.second()[0];
  await new Promise((r) => setTimeout(r, 1100)); // git counts in seconds, and a quick machine did all of this within one
  main.land(10, { '../wrangler.jsonc': '{ "name": "crafty", "vars": { "OPEN_WORLDS": "yes", "AGENTS": "yes", "VILLAGES": "yes", "CROWD": "yes" } }', 'public/home.json': '{ "open": false }' }); // switched since
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push' });
  main.has('refs/heads/live'); // it went out as it landed
  expect(main.suite().says).toMatch(/^#11 broke the game.*not reverted/);
  expect(given(main)).toEqual(['plays', 'throws', 'plays']);
  expect(main.told(11).join()).toMatch(/players at crafty.neondrop.gg have the game of \w+ again/);
  // GitHub takes no other workflows from a workflow than main has.
  const back = main.second().at(-1);
  expect(main.git('rev-parse', `${back}:.github/workflows`)).toBe(main.git('rev-parse', 'origin/main:.github/workflows'));
  expect(main.git('show', `${back}:frontend/public/home.json`), 'what was switched stays so').toBe('{ "open": false }');
  expect(main.git('show', `${back}:wrangler.jsonc`), 'its leader may be older than the worlds it would lead').toBe('{ "name": "crafty", "vars": { "OPEN_WORLDS": "no", "AGENTS": "no", "VILLAGES": "no", "CROWD": "yes" } }');
  // By a new date it would open the worlds that the broken one saved, and lose what it does not know of them (src/game/newerSave.test.ts).
  expect(dated(main, back)).toBe(dated(main, good));
  expect(Number(main.git('log', '-1', '--format=%ct', back)), 'control: it was made later').toBeGreaterThan(Date.parse(dated(main, good)) / 1000);
  main.train(10);
  expect(given(main), 'an hour later main is still broken').toHaveLength(3);
  main.land(12, { 'src/game.txt': 'plays again', 'tests/e2e/a.spec.js': 'game.txt plays again' });
  main.suite();
  main.train(10);
  expect(given(main).slice(3)).toEqual(['plays again']);
}, 90_000);

it('leaves players the broken game where its server is another one by now, and says so', () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays', '../wrangler.jsonc': '{ "vars": {}, "migrations": ["v1"] }' });
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push', '../wrangler.jsonc': '{ "vars": {}, "migrations": ["v1", "v2"] }' });
  main.has('refs/heads/live');
  expect(main.suite().says).toMatch(/^#11 broke the game \(a\), not reverted: .*; PLAYERS STILL HAVE IT$/);
  expect(given(main)).toEqual(['plays', 'throws']);
  expect(main.told(11).join()).toMatch(/players at crafty.neondrop.gg STILL HAVE IT: its server has changed/);
}, 90_000);

it('leaves players the broken game where the last good one would pass for the newest', () => {
  const main = served({ 'vite.config.js': 'by the clock', 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays' });
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push' });
  main.has('refs/heads/live');
  expect(main.suite().says).toMatch(/PLAYERS STILL HAVE IT$/);
  expect(given(main)).toEqual(['plays', 'throws']);
}, 90_000);

it('judges main though what players have cannot be looked at, and says that too', () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays' });
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push' });
  for (const n of [12, 13, 14]) main.land(n, { 'src/o.txt': `${n}` });
  const packs = main.read('package.json');
  main.land(15, { 'package.json': '{ "scripts": { "prepare": "exit 1" } }' }); // `npm install` fails there and nowhere else
  main.has('refs/heads/live');
  main.land(16, { 'package.json': packs });
  expect(main.suite().says).toMatch(/^#11 broke the game \(a\), not reverted: .*; PLAYERS STILL HAVE IT$/);
  expect(main.told(11).join()).toMatch(/STILL HAVE IT: it could not be looked at/);
}, 90_000);

it('gives players the last good game again with the next guard where GitHub took none of it from this one', () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays' });
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push' });
  main.has('refs/heads/live');
  main.refuse('refs/heads/live', 8);
  expect(main.suite({ minute: 1 }).says).toMatch(/PLAYERS STILL HAVE IT$/);
  expect(given(main)).toEqual(['plays', 'throws']);
  main.land(12, { 'src/o.txt': 'x' });
  expect(main.suite().says).toBe('the game still cannot be played: a');
  expect(given(main)).toEqual(['plays', 'throws', 'plays']);
  expect(main.suite().asked, 'nor is it asked again what players have then').toBe(0);
}, 90_000);

it('gives players the last good game again while the mend that somebody pushed past the train is not checked yet', () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays' });
  main.land(11, { 'src/game.txt': 'throws' });
  main.has('refs/heads/live');
  main.suite({ meanwhile: () => main.past({ 'src/game.txt': 'plays again', 'tests/e2e/a.spec.js': 'game.txt plays again' }) });
  expect(given(main)).toEqual(['plays', 'throws', 'plays']);
}, 90_000);

it('a landing by hand keeps what its session committed on a car that was red since, and is told of a check that was red twice', () => {
  const main = served({ 'src/game.txt': 'old' }), { git } = main;
  for (const [key, value] of [['user.name', 'wowlegend'], ['user.email', '36414223+wowlegend@users.noreply.github.com']]) git('config', key, value);
  main.pull(7, { 'src/car.txt': 'x' }, 'x');
  const car = git('rev-parse', 'HEAD');
  main.pull(5, { '../.github/workflows/y.yml': 'on: push' }, 'land:by-hand');
  const own = git('rev-parse', 'HEAD'), push = () => git('push', '-q', '--force', 'origin', 'HEAD:refs/heads/pr-5');
  git('checkout', '-q', '-B', 'pr-5');
  // How a first call leaves the branch when its nine minutes are over before the car's check is.
  git('merge', '-q', '--no-ff', '-m', 'behind the car', car);
  git('update-ref', 'refs/worktree/land/behind', car);
  git('update-ref', 'refs/worktree/land/own', own);
  git('commit', '-q', '--allow-empty', '-m', 'my mend');
  push();
  const told = main.session('go', '--wait');
  expect([told.status, told.stdout, told.stderr]).toEqual([1, expect.stringMatching(/my mend\n[^]*git rebase --onto \w+ \w+/), '']);
  git(...told.stdout.match(/git (rebase --onto \w+ \w+)/)[1].split(' '));
  expect(git('log', '--format=%s', `${own}..HEAD`)).toBe('my mend');
  push();
  main.redTwice();
  expect(main.session('go', '--wait')).toMatchObject({ status: 1, stdout: expect.stringMatching(/^red: lint/) });
}, 90_000);

it('tries again when crafty.neondrop.gg had a bad moment, and waits beside a pull request that lands by hand', () => {
  const main = served({ 'src/game.txt': 'old' });
  main.land(11, { 'src/game.txt': 'new' });
  main.has('refs/live/asked');
  main.refuse('refs/heads/live', 1);
  main.byHand(5);
  main.train(80);
  expect(given(main)).toEqual(['old', 'new']);
}, 90_000);

it('lands a sound pull request though a slow machine did not get the shipped build up once, and stops one whose build never comes up', () => {
  const main = served({ 'src/game.txt': 'old' });
  main.smokeFalls(1);
  main.ready(21, { 'src/game.txt': 'new' });
  main.train(10);
  main.checkout();
  expect(main.read('src/game.txt')).toBe('new');
  main.smokeFalls(2);
  main.ready(22, { 'src/game.txt': 'newer' });
  main.train(10);
  main.checkout();
  expect(main.read('src/game.txt')).toBe('new');
  expect([21, 22].map((n) => main.told(n).join())).toEqual(['', expect.stringMatching(/^This did not land: red: lint/)]);
}, 90_000);

it('has what somebody pushed to main past it checked, and brings it to crafty.neondrop.gg then', () => {
  const main = served({ 'src/game.txt': 'old' });
  main.past({ 'src/game.txt': 'new' });
  expect(main.train(10)).toMatch(/came to main past the train/);
  expect(given(main)).toEqual(['old']);
  main.train(10);
  expect(given(main)).toEqual(['old', 'new']);
}, 90_000);

it('starts no check for one whose files are older than main, and tells it what it would take out', () => {
  const main = served({ 'src/game.txt': 'old', 'src/rule.txt': 'old' });
  main.land(11, { 'src/game.txt': 'new', 'src/rule.txt': 'new' });
  main.byHand(5, { 'src/game.txt': 'old', 'src/rule.txt': 'old' });
  main.train(10);
  expect(main.told(5)[0]).toMatch(/^This did not land: has files older than the main it stands on[^]*`Land #11: x`: frontend\/src\/game\.txt, frontend\/src\/rule\.txt/);
}, 90_000);
