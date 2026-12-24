import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { fixtureGit } from './_isolatedGit.js';
import { clean, EMAIL, mine, NAME, putRight } from '../../scripts/dev/names.mjs';

describe('whose commits these are', () => {
  it('takes a tool\'s lines out of a message, and nothing else', () => {
    expect(clean('Grass moves\n\nIt bends.\n\nCo-Authored-By: Claude <a@b.c>\nClaude-Session: https://claude.ai/x\n')).toBe('Grass moves\n\nIt bends.\n');
    expect(clean('A\n\n\u{1F916} Generated with [Claude Code](https://claude.com/claude-code)\n')).toBe('A\n');
    const kept = 'Claude found it\n\nCo-Authored-By: A Friend <a@b.c>\nThe maps are generated with a seed.\n';
    expect(clean(kept)).toBe(kept);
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
});
