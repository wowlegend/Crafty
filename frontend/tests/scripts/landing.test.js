import { describe, it, expect, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fixtureGit, fixtureGitWith } from './_isolatedGit.js';
import { afterRed, isDue, loses, reach, word } from '../../scripts/ci/train.mjs';
import { isBlind, pieces, seconds } from '../../scripts/ci/full-suite.mjs';
import { mergeRegistry } from '../../scripts/ci/registry-merge.mjs';
import { builtFrom, GAP, isSwitch, ledger, mirror, next, owes, playable, refusal, room, standing, unlisted } from '../../scripts/ci/live.mjs';
import { health, landingLines } from '../../scripts/dev/land.mjs';
import { refsToPrune } from '../../scripts/ci/look-prune.mjs';
import { ownRed } from '../../scripts/ci/_gh.mjs';
import { UNPLAYABLE } from '../e2e/_boot.js';
import { sameNames } from '../../scripts/dev/same-names.mjs';
import { takesOut } from '../../scripts/ci/undone.mjs';
import { broke, firstBad, split, failedSpecs, history, landings, summary, unplayable, verdicts, spare } from '../../scripts/ci/guard.mjs';

const row = (id, state, note) => JSON.stringify({ id, state, note });
const file = (...rows) => `${rows.join('\n')}\n`;

describe('the train', () => {
  const job = (name, conclusion) => ({ name, conclusion });
  it('starts a long check on main when its last run is over and old enough, and never a second one beside it', () => {
    const at = Date.parse('2026-12-24T03:00:00Z'), run = (status, time, conclusion = 'success') => ({ status, conclusion, created_at: `2026-12-24T${time}:00Z` });
    expect(isDue(undefined, 3, at)).toBe(true);
    expect(isDue(run('completed', '00:00'), 3, at)).toBe(true);
    expect(isDue(run('completed', '00:01'), 3, at)).toBe(false);
    expect(isDue(run('queued', '00:00'), 1, at)).toBe(false);
    // One that failed is asked again within the day, so what was mended does not read red until the night.
    const later = Date.parse('2026-12-24T09:00:00Z');
    expect(['success', 'failure'].map((c) => isDue(run('completed', '03:00', c), 24, later))).toEqual([false, true]);
    expect(isDue(run('completed', '03:01', 'failure'), 24, later)).toBe(false);
  });
  it('calls a car red at its first failed job, slow when only time limits were hit, and green only whole', () => {
    expect(word({ status: 'completed', conclusion: 'success' })).toBe('green');
    expect(word({ status: 'in_progress' }, [job('logic', 'failure'), job('play', null)])).toBe('red');
    expect(word({ status: 'completed', conclusion: 'cancelled' }, [job('play', 'cancelled'), job('ci ok', 'failure')])).toBe('slow');
    // An install that failed says nothing of the change; whatever its own steps say does.
    const at = (step) => [{ name: 'logic 1/3', conclusion: 'failure', steps: [{ name: 'Set up job', conclusion: 'success' }, { name: step, conclusion: 'failure' }] }, job('ci ok', 'failure')];
    for (const step of ['Run npm install --no-audit --no-fund', 'Run npx playwright install chromium', 'Run actions/checkout@v7']) expect(word({ status: 'completed', conclusion: 'failure' }, at(step)), step).toBe('slow');
    for (const step of ['Run npx vitest run --shard=1/3', 'Play', 'Run npm run --silent build']) expect(word({ status: 'completed', conclusion: 'failure' }, at(step)), step).toBe('red');
    expect(word({ status: 'in_progress' }, [job('play', null)])).toBe(null);
    expect(word(undefined)).toBe(null);
    // ci.yml's own jobs: when all have passed, the one that adds them up is not waited for.
    const all = ['lint · build · boots', 'logic 1/3', 'logic 2/3', 'logic 3/3', 'play · boot, save'].map((name) => job(name, 'success'));
    expect(word({ status: 'in_progress' }, [...all, job('ci ok', null)])).toBe('green');
    for (const { name } of all) {
      const others = all.filter((j) => j.name !== name);
      expect(word({ status: 'in_progress' }, [...others, job(name, null)]), name).toBe(null);
      expect(word({ status: 'in_progress' }, others), name).toBe(null);
    }
  });
  it('moves main to the furthest green car, past a red one it holds', () => {
    expect(reach([null, 'green', 'red'])).toBe(1);
    expect(reach(['red', 'green', null])).toBe(1);
    expect(reach(['red', null])).toBe(-1);
  });
  it('after a red head stops the PRs red on their own, or a lone one, and otherwise makes the cars smaller', () => {
    expect(afterRed([4, 5, 6], [5])).toEqual({ stop: [5], seats: 0 });
    expect(afterRed([4], [])).toEqual({ stop: [4], seats: 0 });
    expect(afterRed([4, 5, 6], [])).toEqual({ stop: [], seats: 1 });
  });

  it('one that goes first keeps its place while its check runs, and loses it red or idle', () => {
    const now = Date.parse('2026-12-23T10:00:00Z'), old = now - 60 * 60_000;
    const run = (status, minutes) => ({ status, updated_at: new Date(now - minutes * 60_000).toISOString() });
    expect(loses([run('in_progress', 20)], false, old, now)).toBe(null);
    expect(loses([run('completed', 5)], false, old, now)).toBe(null);
    expect(loses([run('completed', 11)], false, old, now)).toMatch(/nothing moved/);
    expect(loses([], false, now, now)).toBe(null);
    expect(loses([run('completed', 1)], true, now, now)).toMatch(/red/);
  });
});

describe('the registry merge', () => {
  it('takes the side that changed a row, keeps both sides\' new rows, and never leaves an id twice', () => {
    const base = file(row('a', 'open', ''), row('b', 'open', ''), row('c', 'open', ''));
    const ours = file(row('a', 'closed', 'ours'), row('b', 'open', ''), row('c', 'open', ''), row('x', 'open', ''));
    const theirs = file(row('a', 'open', ''), row('b', 'closed', 'theirs'), row('c', 'open', ''), row('y', 'open', ''));
    expect(mergeRegistry(base, ours, theirs)).toBe(file(row('a', 'closed', 'ours'), row('b', 'closed', 'theirs'), row('c', 'open', ''), row('x', 'open', ''), row('y', 'open', '')));
  });
  it('keeps the copy further along where both changed it, and drops a row one side deleted', () => {
    const base = file(row('a', 'open', ''), row('b', 'open', ''));
    expect(mergeRegistry(base, file(row('a', 'closed', 'ours')), file(row('a', 'open', 'theirs'), row('b', 'open', '')))).toBe(file(row('a', 'closed', 'ours')));
  });
});

describe('the full suite\'s machines', () => {
  it('take the long files first and alone, the short ones together, every file once, the same way each time', () => {
    const took = new Map([['a', 300], ['b', 40], ['c', 20], ['d', 20], ['e', 4]]);
    expect(pieces(['e', 'd', 'c', 'b', 'a'], took)).toEqual([['a'], ['b'], ['c', 'd', 'e']]);
    expect(pieces(['a', 'b', 'new'], took).flat().sort()).toEqual(['a', 'b', 'new']);
    expect(pieces(['a', 'b'], new Map())).toEqual([['a'], ['b']]);
  });
  it('never share a piece between a spec that draws, for a Mac, and one that draws nothing, for any machine', () => {
    const took = new Map([['a', 20], ['b', 10], ['c', 9], ['d', 8]]);
    expect(pieces(['a', 'b', 'c', 'd'], took, new Set(['b', 'd']))).toEqual([['a', 'c'], ['b', 'd']]);
    expect(isBlind("test.use({ e2eDprCap: SHOTS ? null : 0.5, lean: SHOTS ? false : 'blind' });")).toBe(true);
    expect(isBlind("test.use({ lean: true }); // a 'blind' one would draw nothing")).toBe(false);
  });
  it('counts a retried test with its retry', () => {
    expect(seconds([{ suites: [{ file: 'a', specs: [{ tests: [{ results: [{ duration: 9000 }, { duration: 4000 }] }] }] }] }]).get('a')).toBe(13);
  });
});

describe('the guard', () => {
  it('reads the failed specs and their errors out of a nested report', () => {
    const report = { suites: [{ file: 'a.spec.js', title: 'a.spec.js', specs: [], suites: [{ title: 'phone', specs: [
      { ok: true, title: 'fine' },
      { ok: false, title: 'bad', tests: [{ results: [{ errors: [{ message: 'pageerror: boom' }] }] }] },
    ] }] }] };
    expect(failedSpecs([report])).toEqual([{ file: 'a.spec.js', titles: ['bad'], errors: 'pageerror: boom\n', first: 'phone bad' }]);
  });
  it('counts a test the commit does not have as whole, and a run that died as broken', () => {
    const ran = { suites: [{ file: 'a', specs: [{ ok: false }] }, { file: 'b', specs: [{ ok: true }] }] };
    expect(broke(['a', 'b', 'c'], ran)).toEqual(['a']);
    expect(broke(['a'], { suites: [], errors: [{ message: 'Error: No tests found' }] })).toEqual([]);
    expect(broke(['a'], { suites: [], errors: [{ message: 'the web server exited early' }] })).toEqual(['a']);
  });
  it('looks for a break since the newest run that saw the spec pass, and leaves only one that a verdict since has named', () => {
    const ran = (o) => new Map(Object.entries(o));
    const said = (description, state = 'failure') => [{ sha: 'c', ran: ran({ a: false }), verdict: { state, description } }, { sha: 'b', ran: ran({ a: true, x: true }) }];
    for (const old of ['still failing: b, a', '#1 broke the game (a), not reverted: it is red', '#1 broke b: fix the game or the spec; #2 broke a, c: fix the game or the spec', `still failing: ${'b-long-one, '.repeat(12)}`.slice(0, 138)]) expect(history('a', said(old)), old).toEqual({ old: true });
    // Its guard never came, did not come to this spec, or could not finish taking the landing back.
    const before = said('still failing: b');
    for (const no of [before, [{ ...before[0], verdict: undefined }, before[1]], said('broke, and no landing to look in: a'), said(`#1 broke the game, not reverted yet (a, b): ${'fatal: '.repeat(20)}`.slice(0, 138)), said('#1 broke the game (b), not reverted: src/a.ts: patch does not apply')]) expect(history('a', no), no[0].verdict?.description).toEqual({ since: 'b' });
    expect(history('a', said('nothing broke; unsteady: a', 'success'))).toEqual({ since: 'c' });
    expect(history('a', said('still failing: b; unsteady: x, a'))).toEqual({ since: 'c' });
    expect(history('x', before)).toEqual({ since: 'b' });
    expect(history('new', before)).toEqual({ since: null });
    expect(verdicts([{ suites: [{ file: 'a', specs: [{ ok: true }], suites: [{ specs: [{ ok: false }] }] }] }]).get('a')).toBe(false);
  });
  it('calls no break old whose landing was taken back since, or that nobody judged, and no crash that was a moved expectation', () => {
    const run = (sha, ok, description, crashed) => ({ sha, ran: new Map([['a', ok]]), crashed: new Set(crashed ? ['a'] : []), verdict: { state: 'failure', description } });
    const good = run('good', true, ''), all = 'b-long-one, '.repeat(12);
    const holds = (id) => (id === 'mended' ? 'mended-whole' : null);
    const crash = (...before) => history('a', [...before, good], true, holds);
    // Taken back: named, one of more than a status can name, met again before that, or sound on a later main.
    for (const said of ['#1 broke the game, reverted in mended (b, a)', `#1 broke the game, reverted in mended (${all}`.slice(0, 138), '#1 broke the game, not reverted, main is past it at mended (a)']) {
      expect(crash(run('b', false, said, true)), said).toEqual({ since: 'mended-whole', gone: { since: 'good' } });
      expect(crash(run('c', false, 'the game still cannot be played: a', true), run('b', false, said, true)), said).toEqual({ since: 'mended-whole', gone: { since: 'good' } });
      expect(crash(run('b', false, said.replace('mended', 'later'), true)), said).toEqual({ old: true });
    }
    // A crash hid what fails now: nobody has looked for that yet, whoever is said to have broken the game.
    for (const said of ['#1 broke the game (a), not reverted: it is red', 'the game still cannot be played: a']) expect(history('a', [run('b', false, said, true), good]), said).toEqual({ since: 'good' });
    // What was red before that landing too is still that.
    const moved = run('b', false, '#1 broke a: fix the game or the spec');
    expect(history('a', [run('c', false, '#2 broke the game, reverted in mended (a)', true), moved, good], false, holds)).toEqual({ since: 'mended-whole', gone: { old: true } });
    expect(crash(moved)).toEqual({ since: 'b', known: true });
    expect(history('a', [moved, good])).toEqual({ old: true });
    for (const said of [`not every spec was judged (31 of 40 pieces reported): ${all}`, `broke the game, and no landing to look in: ${all}`, `#1 broke ${all}`]) expect(crash(run('b', false, said.slice(0, 138), true)), said).toEqual({ since: 'good' });
  });
  it('asks about a crash by the test that crashed, and takes no other failure for it', () => {
    const spec = (title, message) => ({ ok: false, title, tests: [{ results: [{ errors: [{ message }] }] }] });
    const report = (...specs) => ({ suites: [{ file: 'a', specs }] });
    const both = report(spec('counts', 'expect(9).toBe(8)'), spec('plays', 'pageerror: boom'));
    expect(failedSpecs([both])[0].first).toBe('plays');
    expect(broke(['a'], both, new Set(['a']))).toEqual(['a']);
    expect(broke(['a'], report(spec('plays', 'expect(9).toBe(8)')), new Set(['a']))).toEqual([]);
  });
  it('reverts for a game that cannot be played, never for a moved expectation', () => {
    expect(unplayable('pageerror: x is not defined')).toBe(true);
    expect(unplayable(`Error: ${UNPLAYABLE} the WebGPU renderer drew a blank world`)).toBe(true);
    expect(unplayable('SETUP: the world never built (isSpawnChunkLoaded) within 90000 ms')).toBe(true);
    expect(unplayable('expect(received).toBe(expected) // Expected: 9, Received: 8')).toBe(false);
  });
  it('says again of an old break that it stops play, first and in the words that hold the next version back', () => {
    const old = [{ file: 'panels.spec.js', errors: 'expect(9).toBe(8)' }, { file: 'missions.spec.js', errors: 'pageerror: boom' }];
    const said = summary(['#2 broke fight: fix the game or the spec'], old);
    expect(said).toMatch(/^the game still cannot be played: missions; #2 broke fight.*still failing: panels$/);
    expect([said, summary([], old.slice(0, 1)), '#1 broke the game (missions), not reverted: it is red', '#1 broke the game, not reverted yet (missions): main kept moving', '#1 broke the game, reverted in 1234567890 (missions)'].map(playable)).toEqual([false, true, false, false, false]);
    const before = [{ sha: 'b', ran: new Map([['missions.spec.js', false]]), verdict: { state: 'failure', description: said } }];
    expect(history('missions.spec.js', before)).toEqual({ old: true });
  });
  it('takes a landing back only when its specs fail on it again, pass before it again, and still fail on main', () => {
    const unit = { before: 'a', after: 'b' };
    const on = (bad) => (sha, files) => (bad.includes(sha) ? files : []);
    expect(spare(unit, ['x'], 'c', on(['b', 'c']))).toBe(null);
    expect(spare(unit, ['x'], 'b', on(['b']))).toBe(null);
    expect(spare(unit, ['x'], 'c', on(['b']))).toMatch(/past it/);
    expect(spare(unit, ['x'], 'c', on(['c']))).toMatch(/unsteady/);
    expect(spare(unit, ['x'], 'c', on(['a', 'b', 'c']))).toMatch(/unsteady/);
  });
  it('splits a push into the cars\' PRs, and a landing by hand from the cars it took in', () => {
    const c = (sha, parent, subject) => ({ sha, parent, subject });
    const cars = [c('b', 'a', 'Land #1: x'), c('q', 'p', 'a commit of #2'), c('d', 'b', 'Land #2: y')];
    expect(split({ before: 'a', after: 'd' }, cars)).toEqual([{ before: 'a', after: 'b', pr: 1 }, { before: 'b', after: 'd', pr: 2 }]);
    const hand = [...cars, c('h', 'g', 'my change'), c('m', 'h', 'Merge')];
    expect(split({ before: 'a', after: 'm' }, hand).at(-1)).toEqual({ before: 'd', after: 'm', pr: null });
  });
  it('lists main\'s landings from the last good commit to the head, oldest first, and nothing when they do not meet', () => {
    const activity = [{ before: 'c', after: 'd' }, { before: 'b', after: 'c' }, { before: 'a', after: 'b' }];
    expect(landings(activity, 'b', 'd')).toEqual([{ before: 'b', after: 'c' }, { before: 'c', after: 'd' }]);
    expect(landings(activity, 'z', 'd')).toBe(null);
  });
});

describe('the pictures checks leave', () => {
  it('go after three days, a look sheet and a film after sixty, and never one of main\'s last ten or one with no date', () => {
    const now = Date.parse('2026-12-24T12:00:00Z'), of = (ref, days) => ({ ref: `refs/${ref}`, date: new Date(now - days * 86_400_000).toISOString() });
    const refs = [of('robot/a-keys', 4), of('robot/b-keys', 2), of('pictures/a', 4), of('phone/a', 4), of('look/a', 4), of('look/b', 61), of('look/c', 61), of('lab/day-a-film', 61), { ref: 'refs/specs/a', date: '' }];
    expect(refsToPrune(refs, ['c'], now)).toEqual(['refs/robot/a-keys', 'refs/pictures/a', 'refs/phone/a', 'refs/look/b', 'refs/lab/day-a-film']);
  });
});

describe('a suite that cannot build', () => {
  it('finds the first landing after which the game no longer builds', () => {
    const line = [1, 2, 3, 4, 5].map((n) => ({ before: `c${n - 1}`, after: `c${n}`, pr: n }));
    for (const bad of [1, 3, 5]) expect(firstBad(line, (sha) => Number(sha.slice(1)) < bad).pr).toBe(bad);
  });

  it('refuses two files that one name could mean on a disk that ignores capitals', () => {
    expect(sameNames(['src/sea/FarIsles.tsx', 'src/sea/farIsles.ts', 'src/sea/ship.ts'])).toEqual([['src/sea/FarIsles.tsx', 'src/sea/farIsles.ts']]);
    expect(sameNames(['src/a/voices.js', 'src/a/voices.ts'])).toHaveLength(1);
    expect(sameNames(['src/a/ring.ts', 'src/a/ring.test.ts', 'src/b/Ring.tsx', 'src/theme/ring.css'])).toEqual([]);
  });
});

describe('what goes live', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const ago = (minutes) => now - minutes * 60_000;

  it('leaves its time between two versions, more when Vercel refused or the game is broken, and none for a repair', () => {
    const gaps = (n) => now - n * GAP, room_ = (books, urgent) => room(books, now, urgent);
    expect(room_({ made: [gaps(0.9), gaps(2)] })).toBe(false);
    expect(room_({ made: [gaps(1.1), gaps(2)] })).toBe(true);
    expect(room_({ made: [gaps(3)], refused: gaps(0.1) })).toBe(false);
    expect(room_({ made: [gaps(3)], refused: gaps(1.1) })).toBe(true);
    expect(room_({ made: [gaps(1.5)], good: false })).toBe(false);
    expect(room_({ made: [gaps(2.1)], good: false })).toBe(true);
    expect(room_({ made: [gaps(0.1)], good: false }, true)).toBe(true);
    expect(room_({ made: [gaps(3)], refused: gaps(0.1) }, true)).toBe(false);
    expect(next({ made: [gaps(3)], refused: gaps(0.1) })).toBe(gaps(-0.9));
  });

  it('gives a build of crafty.neondrop.gg its time before it says that none came', () => {
    expect([standing(true, 60 * 60_000), standing(false, 5 * 60_000), standing(false, 16 * 60_000)]).toEqual(['served', 'building', 'missing']);
  });

  it('counts a version as refused when Vercel says no, or says nothing more for longer than a build takes', () => {
    const said = (state, minutes) => refusal({ state, updated_at: new Date(ago(minutes)).toISOString() }, now);
    expect([said('failure', 1), said('error', 1), said('pending', 16)]).toEqual([true, true, true]);
    expect([said('success', 90), said('pending', 2), refusal(undefined, now)]).toEqual([false, false, false]);
  });

  // A repository of its own and a `gh` that reads its answers from files, for what the scripts ask of the two themselves.
  const standIn = (use) => {
    const top = mkdtempSync(join(tmpdir(), 'landing-')), work = join(top, 'work');
    try {
      for (const dir of ['src/b', 'src/game', 'public']) mkdirSync(join(work, 'frontend', dir), { recursive: true });
      fixtureGit(work, 'init', '-q');
      fixtureGit(work, 'remote', 'add', 'origin', work);
      const says = (path) => join(top, path.replace(/[^\w]/g, '_'));
      writeFileSync(join(top, 'gh'), `#!/bin/sh\nfor a; do :; done\ncat "${top}/$(printf %s "\${a#repos/*/*/}" | tr -c 'A-Za-z0-9_' _)" 2>/dev/null || echo '{"statuses":[],"workflow_runs":[]}'\n`, { mode: 0o755 });
      vi.stubEnv('PATH', `${top}${delimiter}${process.env.PATH}`);
      vi.stubEnv('GIT_DIR', join(work, '.git'));
      vi.stubEnv('GIT_WORK_TREE', work);
      use({
        answer: (path, what) => writeFileSync(says(path), JSON.stringify(what)),
        git: (...a) => fixtureGit(work, ...a),
        commit: (files, words = 'x', hours = 0) => {
          for (const [name, text] of Object.entries(files)) writeFileSync(join(work, 'frontend', name), text);
          fixtureGit(work, 'add', '.');
          fixtureGitWith(work, { GIT_COMMITTER_DATE: `${Math.round(Date.now() / 1000) + hours * 3600} +0000` }, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgSign=false', 'commit', '-qm', words);
          return fixtureGit(work, 'rev-parse', 'HEAD');
        },
        ask: (sha) => fixtureGit(work, 'update-ref', 'refs/live/asked', sha),
      });
    } finally {
      vi.unstubAllEnvs();
      rmSync(top, { recursive: true, force: true });
    }
  };

  it('is still owed when Vercel could not build it, whatever became of the next try', () => standIn(({ answer, commit, ask }) => {
    const up = commit({ 'src/a': '1' }), failed = commit({ 'src/a': '2' }), refused = commit({ 'src/c': '1' });
    const made = (...shas) => answer('deployments?per_page=100', shas.map((sha) => ({ sha, created_at: '2026-12-24T01:00:00Z' })));
    const vercel = (sha, state) => answer(`commits/${sha}/status`, { statuses: [{ context: 'Vercel', state, updated_at: '2026-12-24T01:02:00Z' }] });
    made(failed, up);
    vercel(up, 'success');
    vercel(failed, 'failure');
    ask(failed);
    expect(ledger()).toMatchObject({ last: up, refused: Date.parse('2026-12-24T01:02:00Z') });
    vercel(refused, 'failure');
    ask(refused);
    expect(ledger().last).toBe(up);
    vercel(failed, 'success');
    expect(ledger().last).toBe(failed);
  }));

  // As GitHub answers of a job that reached its limit (scripts/ci/_gh.mjs): nothing in it says `timed_out`.
  const ended = (sha, conclusion, minutes = 31) => ({ id: 1, status: 'completed', conclusion, head_sha: sha.repeat(12), run_started_at: '2026-12-24T01:00:00Z', updated_at: new Date(Date.parse('2026-12-24T01:00:00Z') + minutes * 60_000).toISOString() });
  const limit = (answer) => {
    answer('actions/runs/1/jobs?per_page=50', { jobs: [{ id: 5, name: 'phone, long', conclusion: 'cancelled' }, { id: 6, name: 'keys', conclusion: 'success' }] });
    answer('check-runs/5/annotations', [{ annotation_level: 'failure', title: '', message: 'The job has exceeded the maximum execution time of 45m0s' }]);
  };
  it('waits for a game that is known to be broken by a suite that was cut off by its time limit, or cut off since', () => standIn(({ answer }) => {
    const runs = (...list) => { for (const q of ['branch=main&status=completed', 'branch=main']) answer(`actions/workflows/full.yml/runs?${q}&per_page=20`, { workflow_runs: list }); };
    const said = (sha, state, description) => answer(`commits/${sha.repeat(12)}/status`, { statuses: [{ context: 'full suite', state, description }] });
    limit(answer);
    answer('deployments?per_page=100', []);
    said('a', 'success', 'every spec passed');
    said('b', 'failure', '#12 broke the game (fight), not reverted: it is red');
    runs(ended('b', 'cancelled'), ended('a', 'success'));
    expect(ledger().good).toBe(false);
    expect(health()).toContain('BROKEN at bbbbbbbbbb');
    // What did not see every spec clears nothing, whatever else it names.
    for (const words of ['28 of 30 pieces reported, and none named a failed spec', '28 of 30 pieces reported; #14 broke b: fix the game or the spec', 'the full suite tested nothing: its machines stopped before the game ran, though it builds']) {
      said('c', 'failure', words);
      runs(ended('c', 'cancelled'), ended('b', 'failure'), ended('a', 'success'));
      expect(ledger().good, words).toBe(false);
    }
    // Not judged yet, and one that never began.
    runs(ended('e', 'cancelled', 3), ended('d', 'cancelled'), ended('a', 'success'));
    expect(ledger().good).toBe(true);
    expect(health()).toMatch(/good at aaaaaaaaaa: every spec passed; CUT OFF by its time limit at dddddddddd, not judged yet$/);
  }));
  it('never calls a robot good that ran into its time limit since', () => standIn(({ answer }) => {
    const robots = (...list) => { answer('actions/workflows/robot.yml/runs?branch=main&status=completed&per_page=20', { workflow_runs: list }); return landingLines().find((l) => l.startsWith('robots')); };
    answer('pulls?state=open&base=main&per_page=100', []);
    limit(answer);
    expect(robots(ended('b', 'cancelled', 46), ended('a', 'success'))).toBe('robots      RED at bbbbbbbbbb: phone, long: stopped at its time limit');
    expect(robots(ended('b', 'cancelled', 4), ended('a', 'success'))).toBe('robots      good at aaaaaaaaaa');
    answer('check-runs/5/annotations', [{ annotation_level: 'failure', title: '', message: 'Canceling since a higher priority waiting request for robot exists' }]);
    expect(robots(ended('b', 'cancelled', 46), ended('a', 'success'))).toBe('robots      good at aaaaaaaaaa');
  }));

  it('takes a red where the shipped build is started for a machine\'s doing, at first, and one anywhere else in that job for the commit\'s', () => standIn(({ answer }) => {
    const red = (step) => { answer('actions/runs/1/jobs?per_page=50', { jobs: [{ name: 'lint · build · boots', conclusion: 'failure', steps: [{ name: 'Set up job', conclusion: 'success' }, { name: step, conclusion: 'failure' }] }, { name: 'ci ok', conclusion: 'failure' }] }); return [ownRed('a'), ownRed('a', true)]; };
    answer('actions/workflows/ci.yml/runs?head_sha=a&event=workflow_dispatch&per_page=10', { workflow_runs: [{ id: 1, status: 'completed', conclusion: 'failure' }] });
    expect(red('The production build boots and draws')).toEqual([true, false]);
    expect(red('Run npm run --silent build')).toEqual([true, true]);
    expect(red('Run npm install --no-audit --no-fund')).toEqual([false, false]);
  }));

  it('is whatever changes what a player gets: the game, its styles and how it is served, but not a test or the switch', () => standIn(({ commit }) => {
    const vercel = (on, age) => `{ "main": ${on}, "Cache-Control": "max-age=${age}" }`;
    const up = commit({ 'src/a': '1', 'src/b/a.test.ts': '1', 'vercel.json': vercel(true, 60) });
    const same = commit({ 'src/b/a.test.ts': '2', 'vercel.json': vercel(false, 60) });
    expect(owes(up, same, 'vercel')).toBe(false);
    const header = commit({ 'vercel.json': vercel(false, 0) });
    expect(owes(same, header)).toBe(true);
    const styles = commit({ 'tailwind.config.cjs': '1' });
    expect(owes(header, styles, 'vercel')).toBe(true);
    // An address that only sends players on needs what does that, and nothing else; one that keeps them needs the game.
    const open = commit({ 'public/home.json': '{ "open": true }' }), restyled = commit({ 'tailwind.config.cjs': '2' });
    expect(owes(open, restyled, 'cloudflare')).toBe(false);
    // But for an icon on a home screen, which stays where it is: its game gets the news once a day.
    expect(owes(open, commit({ 'tailwind.config.cjs': '2, a day later' }, 'x', 25), 'cloudflare')).toBe(true);
    const sends = commit({ 'src/game/newHome.ts': '1' });
    expect(owes(restyled, sends, 'cloudflare')).toBe(true);
    const paused = commit({ 'public/home.json': '{ "open": false }' });
    expect(owes(paused, commit({ 'tailwind.config.cjs': '3' }), 'cloudflare')).toBe(true);
  }));

  const later = (minutes) => ({ now: Date.now() + minutes * 60_000 });
  it('comes to crafty.neondrop.gg once an hour, as main stands then, and at once when it takes a broken landing back', () => standIn(({ answer, commit, git }) => {
    const there = () => git('rev-parse', 'refs/heads/live'), said = [], to = (sha, at, more) => mirror(sha, (s) => said.push(s), { ...later(at), ...more });
    const one = commit({ 'src/a': '1' });
    to(one, 0);
    const two = commit({ 'src/a': '2' });
    expect([to(two, 20), there()]).toEqual([true, one]);
    expect([to(two, 61), there()]).toEqual([false, two]);
    // It waited an hour for its turn: the next one's hour begins when it went, not when it was made.
    answer('activity?ref=refs/heads/live&per_page=1', [{ timestamp: new Date(later(61).now).toISOString() }]);
    const three = commit({ 'src/a': '3' });
    expect([to(three, 90), there()]).toEqual([true, two]);
    expect([to(three, 122), there()]).toEqual([false, three]);
    // One from before, and one with nothing new in it, are no version.
    expect([to(two, 500), to(commit({ 'src/b/a.test.ts': '1' }), 500), there()]).toEqual([false, false, three]);
    // Nor is a game known to be broken; what takes a landing back goes whatever the hour.
    expect([to(commit({ 'src/a': 'throws' }), 500, { good: false }), there()]).toEqual([false, three]);
    const back = commit({ 'src/a': '4' }, 'Revert #4: it broke the game on main');
    expect([to(back, 0, { good: false }), there()]).toEqual([false, back]);
    // And a fix that asks for it (`go --now`).
    const fix = commit({ 'src/a': '5' });
    expect([to(fix, 1, { good: false, urgent: true }), there()]).toEqual([false, fix]);
    expect(said).toHaveLength(5);
  }));
  it('has crafty.neondrop.gg wait for the suite or the guard that may call a broken main good, and for GitHub when it will not say', () => standIn(({ answer, commit, git }) => {
    const there = () => git('rev-parse', 'refs/heads/live'), to = (sha, at, good) => mirror(sha, () => {}, { ...later(at), good }), one = commit({ 'src/a': '1' });
    to(one, 0);
    // Taken back before crafty.neondrop.gg ever had it: that is no hurry there.
    commit({ 'src/a': 'throws' }, 'Land #7: x');
    commit({ 'src/a': '1' }, 'Revert #7: it broke the game on main');
    const past = commit({ 'src/a': 'throws' }); // past the train, so what takes it back names the commit
    const undone = commit({ 'src/a': '2' }, `Revert ${past.slice(0, 10)}: it broke the game on main`);
    expect([to(undone, 20, false), there()]).toEqual([true, one]);
    const two = commit({ 'src/a': 'throws again' });
    expect([to(two, 20, false), to(two, 61, false), there()]).toEqual([true, false, one]);
    const at = (suite, guard) => { for (const [w, status] of [['full', suite], ['guard', guard]]) answer(`actions/workflows/${w}.yml/runs?branch=main&per_page=5`, { workflow_runs: [{ status }] }); };
    at('in_progress', 'completed');
    expect([to(two, 61, false), there()]).toEqual([true, one]);
    at('completed', 'queued'); // the suite ended red, and the guard is still to say whether it is only unsteady
    expect([to(two, 61, false), there()]).toEqual([true, one]);
    at('completed', 'completed');
    expect([to(two, 61, false), there()]).toEqual([false, one]);
    answer('activity?ref=refs/heads/live&per_page=1', null);
    expect([to(two, 61, true), there()], 'it may have moved a minute ago').toEqual([true, one]);
  }));
  it('comes to crafty.neondrop.gg from a main whose history was written anew, and what did not go is said', () => standIn(({ commit, git }) => {
    const there = () => git('rev-parse', 'refs/heads/live'), said = [], to = (sha) => mirror(sha, (s) => said.push(s), later(61));
    to(commit({ 'src/a': '1' }));
    git('checkout', '-q', '--orphan', 'anew');
    const anew = commit({ 'src/a': '2' });
    to(anew);
    expect(there()).toBe(anew);
    // Somebody else moved it after it was looked at: fetched from a copy of before, pushed to what is there now.
    const next = commit({ 'src/a': '3' });
    git('clone', '-q', '--bare', '.', '../before.git');
    git('config', 'remote.origin.pushurl', git('config', 'remote.origin.url'));
    git('config', 'remote.origin.url', '../before.git');
    git('update-ref', 'refs/heads/live', next);
    to(commit({ 'src/a': '4' }));
    expect(there()).toBe(next);
    expect(said.at(-1)).toMatch(/DID NOT GO to crafty.neondrop.gg: ! \[rejected\]/);
  }));

  it('stops a branch whose files are older than the main it stands on, and none that works on what landed, takes one file back or means it', () => standIn(({ commit, git }) => {
    const first = { 'src/a.js': 'a1', 'src/a.test.js': 't1', 'src/b.js': 'b1' };
    commit(first);
    commit({ 'src/a.js': 'a2', 'src/a.test.js': 't2' }, 'Land #7: The limits');
    const main = commit({ 'src/a.js': 'a3' }, 'Land #8: Lower, says @who');
    const from = (files, words) => { git('checkout', '-q', '--detach', main); return takesOut(main, commit(files, words)); };
    const no = from({ ...first, 'src/mine.js': 'mine' });
    expect(no.why).toMatch(/: a\.js, a\.test\.js$/);
    expect(no.more).toMatch(/^- `Land #8: Lower, says @who`: frontend\/src\/a\.js\n- `Land #7: The limits`: frontend\/src\/a\.js, frontend\/src\/a\.test\.js\n\n/);
    expect(from({ ...first, 'src/mine.js': 'mine' }, 'Unlimited\n\nTakes back #7: nobody liked it')).toBe(null);
    expect(from({ 'src/a.js': 'a4', 'src/a.test.js': 't4' })).toBe(null);
    expect(from({ 'src/a.js': 'a1' })).toBe(null);
  }), 20_000);

  it('is read from the page', () => {
    expect(builtFrom('<head><meta name="build" content="5dda4063010b4789f32ed6ccf876344a60fb08d7 2026-12-23T11:35:00Z"></head>')).toBe('5dda4063010b4789f32ed6ccf876344a60fb08d7');
    expect(builtFrom('<head></head>')).toBe(null);
  });

  it('is known to lack what a first visit is quick by, at the tiers for which the build wrote nothing', () => {
    const built = (at) => gzipSync(JSON.stringify({ programs: ['a', 'b'], lines: [], at, soon: 1 }));
    expect(unlisted(built({ low: [0], med: [], high: [0, 1] }))).toEqual(['med']);
    expect(unlisted(built({ low: [0], med: [1], high: [0, 1] }))).toEqual([]);
  });

  it('is nobody\'s change when the guard looks for a culprit', () => {
    expect(isSwitch('Live: every landing so far')).toBe(true);
    const commits = [['a', 'm', 'Land #1: one'], ['b', 'a', 'Goes live from here, when a version is due'], ['c', 'b', 'Not a live version'], ['d', 'c', 'Land #2: two']].map(([sha, parent, subject]) => ({ sha, parent, subject }));
    expect(split({ before: 'm', after: 'd' }, commits)).toEqual([{ before: 'm', after: 'a', pr: 1 }, { before: 'c', after: 'd', pr: 2 }]);
  });
});
