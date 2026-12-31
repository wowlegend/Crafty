import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { hashWord, scanText, wordRule } from '../../scripts/ci/opsec-scan.mjs';
import { fixtureGit, isolatedGitEnv } from './_isolatedGit.js';

// The repo is public and a push cannot be taken back, so this scan is the last thing between a machine's paths or a key
// and everyone. This file is exempt from the scan: it holds the shapes the scan refuses.
const ids = (text) => scanText(text, 'a').map((f) => f.rule);
const home = ['', 'Users', 'someone', 'Code', 'notes.md'].join('/');

describe('opsec-scan', () => {
  it('refuses home paths, keys and an assistant\'s signature', () => {
    expect(ids(`"command": "${home}"`)).toEqual(['home-path']);
    expect(ids(`// see ${home}`), 'a comment is published too').toEqual(['home-path']);
    expect(ids('/home/alice/secrets/x')).toEqual(['home-path']);
    const tail = 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z';
    for (const key of [`ghp_${tail}Zz09`, 'AKIAIOSFODNN7EXAMPLE', '-----BEGIN RSA PRIVATE KEY-----', `sk-ant-api03-${tail}`, `sk-proj-${tail}`, `sk_${'0a1b'.repeat(12)}`, `hf_${tail}`, `gho_${tail}`, `ghs_${tail}`]) expect(ids(`KEY=${key}`), key).toEqual(['secret']);
    expect(ids('feat: thing\n\nCo-Authored-By: Claude <x>')).toEqual(['agent-attribution']);
  });

  it('refuses a word it knows only as a hash, in any case and inside a longer name, and does not print it', () => {
    const rules = [wordRule([hashWord('Quillobert')])];
    for (const text of ['made for Quillobert', 'QUILLOBERT, twice', 'the quillobert-floor', 'quillobert_floor']) {
      const found = scanText(text, 'a', rules);
      expect(found.map((f) => f.rule), text).toEqual(['blocked-word']);
      expect(JSON.stringify(found).toLowerCase()).not.toContain('quillobert');
    }
    expect(scanText('a quill, and robert', 'a', rules)).toEqual([]);
  });

  it('lets through what only looks like one', () => {
    for (const text of ['/home/runner/work/Crafty/Crafty/frontend', './frontend/src/x.js', 'task-cards-and-other-long-hyphenated-words', '- NO "Co-Authored-By: Claude" footer.']) {
      expect(ids(text), text).toEqual([]);
    }
  });

  describe('over a repo', () => {
    const APP = resolve(import.meta.dirname, '../..'), dirs = [];
    const folder = () => { dirs.push(mkdtempSync(join(tmpdir(), 'crafty-opsec-'))); return dirs.at(-1); };
    afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
    const run = (dir, ...how) => spawnSync(process.execPath, [resolve(APP, 'scripts/ci/opsec-scan.mjs'), ...how], { cwd: dir, encoding: 'utf8', env: isolatedGitEnv() });
    const tracks = (fill) => {
      const dir = folder();
      fixtureGit(dir, 'init', '-q');
      fill?.(dir);
      fixtureGit(dir, 'add', '-A');
      return dir;
    };
    const scan = (fill) => run(tracks(fill), '--all');

    it('stops on a tracked file, or a link, that holds a home path, and names it', () => {
      const file = scan((d) => writeFileSync(join(d, 'notes.md'), `\n${home}\n`));
      expect(file.status).toBe(1);
      expect(file.stdout).toMatch(/notes\.md:2 {2}\[home-path\]/);
      expect(scan((d) => symlinkSync(home, join(d, 'link'))).status, 'git publishes where a link points').toBe(1);
    });

    it('reads a long file, a picture and one whose name git writes in quotes', () => {
      expect(scan((d) => writeFileSync(join(d, 'long.json'), `${'x\n'.repeat(1_100_000)}${home}\n`)).status).toBe(1);
      expect(scan((d) => writeFileSync(join(d, 'a.png'), Buffer.concat([Buffer.from([137, 80, 78, 71, 0, 255]), Buffer.from(`File\0${home}`), Buffer.from([0, 200])]))).status).toBe(1);
      expect(scan((d) => writeFileSync(join(d, '\u65e5\u8bb0.md'), home)).status).toBe(1);
    });

    it('reads on when the first file is an empty one', () => {
      expect(scan((d) => writeFileSync(join(d, 'a'), '')).status).toBe(0);
      expect(scan((d) => { writeFileSync(join(d, 'a'), ''); writeFileSync(join(d, 'b.md'), home); }).status).toBe(1);
    });

    it('passes a clean repo, and does not pass one it could not read', () => {
      expect(scan((d) => writeFileSync(join(d, 'notes.md'), 'see docs/notes.md\n')).status).toBe(0);
      expect(scan().status).toBe(3);
    });

    it('before a commit, reads what is staged and not what lies in the folder', () => {
      const dir = tracks((d) => writeFileSync(join(d, 'notes.md'), home));
      writeFileSync(join(dir, 'notes.md'), 'nothing');
      expect(run(dir).status).toBe(1);
      fixtureGit(dir, 'add', '-A');
      expect(run(dir).status).toBe(0);
    });

    describe('at a push, by the hook itself', () => {
      /** A clone with its one commit on origin, and what may be done in it. */
      const clone = (from) => {
        const top = folder(), work = join(top, 'work'), origin = from ?? join(top, 'origin.git');
        if (from) fixtureGit(top, 'clone', '-q', '--depth', '1', `file://${from}`, 'work');
        else { fixtureGit(top, 'init', '-q', '--bare', '-b', 'main', 'origin.git'); fixtureGit(top, 'init', '-q', '-b', 'main', 'work'); fixtureGit(work, 'remote', 'add', 'origin', origin); }
        const git = (...a) => fixtureGit(work, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgSign=false', ...a);
        const put = (text, said, ...how) => { writeFileSync(join(work, 'notes.md'), text); git('add', '-A'); git('commit', '-q', '-m', said, ...how); };
        /** Null when it went out, or why not. */
        const push = (what = 'HEAD:refs/heads/x') => { try { fixtureGit(work, 'push', '-q', 'origin', what); return null; } catch (e) { return `${e.stdout}${e.stderr}`; } };
        const out = () => fixtureGit(origin, 'log', '-p', '--all');
        if (!from) {
          for (const dir of ['.githooks', 'frontend/scripts/ci']) mkdirSync(join(work, dir), { recursive: true });
          cpSync(join(APP, '../.githooks/pre-push'), join(work, '.githooks/pre-push'));
          cpSync(join(APP, 'scripts/ci/opsec-scan.mjs'), join(work, 'frontend/scripts/ci/opsec-scan.mjs'));
          put('nothing', 'one');
          expect(push('main')).toBe(null);
        }
        git('config', 'core.hooksPath', '.githooks');
        return { git, put, push, out, origin };
      };

      it('lets nothing out that one commit put in and the next took out, till it is in none', () => {
        const { git, put, push, out } = clone();
        put(home, 'by mistake');
        expect(push()).toMatch(/home-path/);
        put('nothing', 'taken out');
        expect(push()).toMatch(new RegExp(`notes\\.md:1 in commit ${git('rev-parse', '--short', 'HEAD^')}`));
        expect(out()).not.toContain(home);
        git('reset', '-q', '--soft', 'HEAD~2');
        put('mended', 'made anew');
        expect(push()).toBe(null);
        expect(out()).toContain('made anew');
      });

      it('shows twenty of a great many, each with its commit, and says how many more there are', () => {
        const { git, put, push } = clone();
        put(`${home}\n`.repeat(25), 'by mistake');
        const said = push(), by = git('rev-parse', '--short', 'HEAD');
        expect([said.match(new RegExp(`notes\\.md:\\d+ in commit ${by}`, 'g')).length, /25 finding\(s\)[^]*and 5 more/.test(said)]).toEqual([20, true]);
      });

      it('reads a branch that is not checked out, and what a commit says', () => {
        const { git, put, push, out } = clone();
        put(home, 'by mistake');
        git('branch', 'other');
        git('reset', '-q', '--hard', 'HEAD^');
        expect(push('other')).toMatch(/home-path/);
        put('two', `see ${home}`);
        expect(push()).toMatch(/home-path/);
        expect(out()).not.toContain(home);
      });

      it('in a clone with little history, reads what is new and leaves what is out already', () => {
        const first = clone();
        first.git('config', 'core.hooksPath', '/dev/null');
        first.put(home, 'long ago');
        first.push('main');
        // It holds that one commit, and not the name main has for it any more.
        const { git, put, push } = clone(first.origin);
        git('remote', 'set-head', 'origin', '--delete');
        git('update-ref', '-d', 'refs/remotes/origin/main');
        put('two', 'mine');
        expect(push()).toBe(null);
        put(`${home} and more`, 'by mistake');
        expect(push('HEAD:refs/heads/y')).toMatch(/home-path/);
      });
    });
  });
});
