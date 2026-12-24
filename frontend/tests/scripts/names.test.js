import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { fixtureGit, fixtureGitWith } from './_isolatedGit.js';
import { clean, EMAIL, marked, mine, NAME, putRight } from '../../scripts/dev/names.mjs';

describe('whose commits these are', () => {
  it('takes a tool\'s lines out of a message, and nothing else', () => {
    expect(clean('Grass moves\n\nIt bends.\n\nCo-Authored-By: Claude <a@b.c>\nClaude-Session: https://claude.ai/x\n')).toBe('Grass moves\n\nIt bends.\n');
    expect(clean('A\n\n\u{1F916} Generated with [Claude Code](https://claude.com/claude-code)\n')).toBe('A\n');
    const kept = 'Claude found it\n\nCo-Authored-By: A Friend <a@b.c>\nThe maps are generated with a seed.\n';
    expect(clean(kept)).toBe(kept);
  });

  it('says what made it in the last line, once, under a blank line or with the lines of its kind', () => {
    expect(marked('Land #1: x', 'crafty train')).toBe('Land #1: x\n\nMade-by: crafty train\n');
    expect(marked('look: warmer\n', 'cloud session')).toBe('look: warmer\n\nMade-by: cloud session\n');
    expect(marked('A\n\nIt bends.\n\nCo-Authored-By: A Friend <a@b.c>\n', 'cloud session')).toBe('A\n\nIt bends.\n\nCo-Authored-By: A Friend <a@b.c>\nMade-by: cloud session\n');
    expect(marked('voil\u00c3\u00a0\n', 'cloud session')).toBe('voil\u00c3\u00a0\n\nMade-by: cloud session\n'); // an \u00e0 as its two bytes
    const said = 'A\n\nMade-by: crafty train\n';
    expect(marked(said, 'cloud session')).toBe(said);
    expect(marked('A\n', '')).toBe('A\n');
    const by = (name) => mine(`tree a\nauthor ${name} <x@y.z> 1 +0000\ncommitter ${name} <x@y.z> 1 +0000\n\nA\n`).split('\n').slice(4).join('\n');
    expect(['Claude', 'crafty train', 'dependabot[bot]'].map(by)).toEqual(['A\n\nMade-by: cloud session\n', 'A\n\nMade-by: crafty train\n', 'A\n']);
  });

  it('leaves a commit alone when it is his already, with its signature', () => {
    const his = `tree a\nparent b\nauthor ${NAME} <${EMAIL}> 1 +0000\ncommitter GitHub <noreply@github.com> 1 +0000\ngpgsig -----BEGIN\n x\n -----END\n\nMerge\n`;
    expect(mine(his)).toBe(his);
    expect(mine(his, () => 'c')).toBe(`tree a\nparent c\nauthor ${NAME} <${EMAIL}> 1 +0000\ncommitter ${NAME} <${EMAIL}> 1 +0000\n\nMerge\n`);
  });

  const dir = mkdtempSync(join(tmpdir(), 'names-'));
  const cwd = process.cwd();
  afterAll(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });
  it('puts a branch right from its first wrong commit on: the same files, dates and merges', () => {
    const git = (...a) => fixtureGit(dir, '-c', 'commit.gpgsign=false', ...a);
    const commit = (by, file) => { writeFileSync(join(dir, file), file); git('add', '-A'); git('-c', `user.name=${by}`, '-c', `user.email=${by === NAME ? EMAIL : 'x@y.z'}`, 'commit', '-q', '-m', `${file} caf\u00e9`, '--date', '2026-01-02T03:04:05+08:00'); return git('rev-parse', 'HEAD'); };
    git('init', '-q', '-b', 'main');
    commit('bot', 'old'); git('branch', 'base');
    const good = commit(NAME, 'a'); git('checkout', '-q', '-b', 'side'); commit('bot', 'b'); git('checkout', '-q', 'main'); commit(NAME, 'c');
    git('-c', 'user.name=bot', '-c', 'user.email=x@y.z', 'merge', '-q', '--no-ff', '-m', 'join', 'side');
    process.chdir(dir);
    const was = git('rev-parse', 'HEAD'), now = putRight(was, 'base');
    process.chdir(cwd);
    const say = (sha, format) => git('log', '--topo-order', `--format=${format}`, `base..${sha}`);
    expect(say(now, '%T %ad %cd %s')).toBe(say(was, '%T %ad %cd %s'));
    expect([...new Set(say(now, '%an <%ae> %cn <%ce>').split('\n'))]).toEqual([`${NAME} <${EMAIL}> ${NAME} <${EMAIL}>`]);
    expect(say(now, '%H')).toContain(good);
    expect(git('rev-parse', `${now}^2^`)).toBe(good);
  });

  it('takes none of main\'s own old commits for the branch\'s in a clone of the last few, which a cloud machine has', () => {
    const all = join(dir, 'all'), few = join(dir, 'few');
    const git = (...a) => fixtureGit(all, ...a);
    const commit = (by, n) => git('-c', 'commit.gpgsign=false', '-c', `user.name=${by}`, '-c', `user.email=${by === NAME ? EMAIL : 'x@y.z'}`, 'commit', '-q', '--allow-empty', '-m', `${by} ${n}`);
    fixtureGit(dir, 'init', '-q', '-b', 'main', all);
    git('config', 'uploadpack.allowFilter', 'true');
    for (let n = 0; n < 9; n++) commit('bot', n);
    git('checkout', '-q', '-b', 'pr'); commit(NAME, 'fix'); git('checkout', '-q', 'main');
    for (let n = 9; n < 15; n++) commit('bot', n);
    fixtureGit(dir, 'clone', '-q', '--depth', '4', '--no-single-branch', `file://${all}`, few);
    const was = git('rev-parse', 'pr');
    process.chdir(few);
    const now = putRight(was);
    process.chdir(cwd);
    expect(now).toBe(was);
  });

  it('a clone has the hook that says so: on what is new there, a merge too, and never on a commit from elsewhere that is amended or picked', () => {
    const app = resolve(import.meta.dirname, '../..'), at = join(dir, 'hooked');
    fixtureGit(dir, 'init', '-q', '-b', 'main', at);
    mkdirSync(join(at, '.hooks')); mkdirSync(join(at, 'frontend'));
    symlinkSync(join(app, 'scripts'), join(at, 'frontend/scripts'));
    for (const hook of fixtureGit(app, 'ls-files', '--full-name', ':/.githooks').split('\n')) copyFileSync(join(app, '..', hook), join(at, '.hooks', basename(hook)));
    for (const [key, value] of [['core.hooksPath', '.hooks'], ['user.name', NAME], ['user.email', EMAIL], ['commit.gpgsign', 'false']]) fixtureGit(at, 'config', key, value);
    const on = (cloud) => (...a) => fixtureGitWith(at, { CLAUDE_CODE_REMOTE: String(cloud), GITHUB_ACTIONS: '' }, ...a), his = on(false), cloud = on(true);
    const last = () => his('log', '-1', '--format=%B');
    his('commit', '-q', '--allow-empty', '-m', 'His');
    cloud('commit', '-q', '--amend', '--allow-empty', '--no-edit');
    expect(last()).toBe('His');
    his('branch', 'side');
    cloud('commit', '-q', '--allow-empty', '-m', 'A\n\nCo-Authored-By: Claude <a@b.c>');
    expect(last()).toBe('A\n\nMade-by: cloud session');
    his('checkout', '-q', 'side'); his('commit', '-q', '--allow-empty', '-m', 'His other'); his('checkout', '-q', 'main');
    cloud('merge', '-q', '-m', 'Join', 'side');
    expect(last()).toBe('Join\n\nMade-by: cloud session');
    cloud('cherry-pick', '--allow-empty', 'side');
    expect(last()).toBe('His other');
  });
});
