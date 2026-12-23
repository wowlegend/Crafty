import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PRIVATE_NAMES, scanText } from '../../scripts/ci/opsec-scan.mjs';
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
    for (const name of [PRIVATE_NAMES[0], PRIVATE_NAMES[0].toLowerCase(), PRIVATE_NAMES[0].toUpperCase()]) expect(ids(`made for ${name}`), 'a case of the private name').toEqual(['child-name']);
    expect(ids('feat: thing\n\nCo-Authored-By: Claude <x>')).toEqual(['agent-attribution']);
  });

  it('lets through what only looks like one', () => {
    for (const text of ['/home/runner/work/Crafty/Crafty/frontend', './frontend/src/x.js', 'task-cards-and-other-long-hyphenated-words', '- NO "Co-Authored-By: Claude" footer.']) {
      expect(ids(text), text).toEqual([]);
    }
  });

  describe('as the hook and CI run it, over a repo', () => {
    const dirs = [];
    afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
    const scan = (fill) => {
      const dir = mkdtempSync(join(tmpdir(), 'crafty-opsec-'));
      dirs.push(dir);
      fixtureGit(dir, 'init', '-q');
      fill?.(dir);
      fixtureGit(dir, 'add', '-A');
      const cli = resolve(import.meta.dirname, '../../scripts/ci/opsec-scan.mjs');
      return spawnSync(process.execPath, [cli, '--all'], { cwd: dir, encoding: 'utf8', env: isolatedGitEnv() });
    };

    it('stops on a tracked file, or a link, that holds a home path, and names it', () => {
      const file = scan((d) => writeFileSync(join(d, 'notes.md'), `${home}\n`));
      expect(file.status).toBe(1);
      expect(file.stdout).toMatch(/notes\.md:1 {2}\[home-path\]/);
      expect(scan((d) => symlinkSync(home, join(d, 'link'))).status, 'git publishes where a link points').toBe(1);
    });

    it('passes a clean repo, and does not pass one it could not read', () => {
      expect(scan((d) => writeFileSync(join(d, 'notes.md'), 'see docs/notes.md\n')).status).toBe(0);
      expect(scan().status).toBe(3);
    });
  });
});
