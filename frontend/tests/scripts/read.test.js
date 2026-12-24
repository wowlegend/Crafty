import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixtureGit, isolatedGitEnv } from './_isolatedGit.js';
import { changed, readers } from '../../scripts/dev/read.mjs';
import { brought, said } from '../../scripts/ci/known-faults.mjs';
import { out } from '../../scripts/dev/orient.mjs';

describe('what nobody has read yet', () => {
  it('a move counts for nothing, a picture and a test neither, and a moved file is known by both its places', () => {
    expect(changed([
      '0\t0\tfrontend/src/{ => player}/keys.ts',
      '12\t3\tfrontend/src/{ => player}/Player.tsx',
      '9\t9\tfrontend/src/a.ts => frontend/src/b.ts',
      '-\t-\tfrontend/src/render/models/husk.glb',
      '40\t0\tfrontend/src/fight/scrape.test.ts',
    ].join('\n'))).toEqual([
      { added: 12, path: 'frontend/src/player/Player.tsx', was: 'frontend/src/Player.tsx' },
      { added: 9, path: 'frontend/src/b.ts', was: 'frontend/src/a.ts' },
    ]);
  });

  it('who may come in, what may be spent and what strangers are given to run are read by whoever reads what friends do', () => {
    const files = changed('3\t1\twrangler.jsonc\n2\t0\tfrontend/vercel.json\n4\t0\tfrontend/public/agents/play.mjs\n1\t1\tfrontend/public/agents.md');
    expect(readers(files).map((r) => [r.name, r.files.length])).toEqual([['friends', 4]]);
  });

  it('every file has one reader, none has more than one can take in, and a few lines go with their neighbour', () => {
    const files = [
      ...Array.from({ length: 20 }, (_, i) => ({ added: 500, path: `frontend/src/render/f${i}.ts`, was: '' })),
      { added: 30, path: 'frontend/src/net/session.ts', was: '' }, { added: 40, path: 'frontend/api/room.js', was: '' },
      { added: 900, path: 'frontend/src/player/Player.tsx', was: '' }, { added: 5, path: '.github/workflows/ci.yml', was: '' },
    ];
    const all = readers(files);
    expect(all.flatMap((r) => r.files.map((f) => f.path)).sort()).toEqual(files.map((f) => f.path).sort());
    expect(Math.max(...all.map((r) => r.lines))).toBeLessThanOrEqual(4500);
    expect(all.map((r) => r.name)).toEqual(['friends+player-and-input', 'picture-1', 'picture-2', 'picture-3', 'landing']);
  });
});

it('is counted in a clone of the last few commits too, after main got new ids, and up to what was read', () => {
  const top = mkdtempSync(join(tmpdir(), 'read-')), all = join(top, 'all');
  const git = (...a) => fixtureGit(all, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a);
  const land = (n) => { writeFileSync(join(all, 'frontend/src/a.ts'), Array.from({ length: n }, (_, i) => `const n${i} = ${i};\n`).join('')); git('add', '.'); git('commit', '-qm', `Land #${n}: x`); };
  try {
    for (const dir of ['frontend/src', 'frontend/scripts/dev', 'frontend/scripts/ci', 'memory/reads']) mkdirSync(join(all, dir), { recursive: true });
    for (const f of ['dev/read.mjs', 'ci/_gh.mjs']) copyFileSync(resolve(import.meta.dirname, '../../scripts', f), join(all, 'frontend/scripts', f));
    git('init', '-q', '-b', 'main');
    land(1);
    const read = (to) => { writeFileSync(join(all, 'memory/reads/one.json'), JSON.stringify({ to, tree: git('rev-parse', 'HEAD^{tree}'), at: '2026-12-24T01:01:00.000Z' })); };
    const run = (name, ...args) => {
      fixtureGit(top, 'clone', '-q', '--depth', '4', `file://${all}`, name);
      return spawnSync(process.execPath, ['frontend/scripts/dev/read.mjs', ...args], { cwd: join(top, name), env: isolatedGitEnv(), encoding: 'utf8' });
    };
    read(git('rev-parse', 'HEAD'));
    for (let n = 2; n < 12; n++) land(n);
    expect(run('few').stdout).toMatch(/^not read yet: 10 new lines of 10 landings/);
    // The record of a commit that main no longer has: its files say which it is.
    writeFileSync(join(all, 'memory/reads/one.json'), git('show', 'HEAD:memory/reads/one.json').replace(/"to":"\w+"/, `"to":"${'1'.repeat(40)}"`));
    land(12);
    expect(run('renamed').stdout).toMatch(/^not read yet: 11 new lines of 11 landings/);
    writeFileSync(join(top, 'said.json'), '{ "readers": 5 }');
    expect(run('done', '--done', join(top, 'said.json'))).toMatchObject({ status: 1, stderr: expect.stringContaining('needs "to"') });
  } finally {
    rmSync(top, { recursive: true, force: true });
  }
});

it('a serious known fault is named, a small one counted, and no answer is not called good', () => {
  const v = { a: { name: 'left', severity: 'high', fixAvailable: true }, b: { name: 'right', severity: 'low' } };
  expect(said({ metadata: { vulnerabilities: { total: 2 } }, vulnerabilities: v })).toMatchObject({ serious: ['left (high)'] });
  expect(said({ metadata: { vulnerabilities: { total: 1 } }, vulnerabilities: { b: v.b } })).toEqual({ serious: [], text: 'no serious fault known, 1 small' });
  expect(said({ message: 'ENOTFOUND' }).text).toMatch(/not asked/);
});

it('a change is stopped for a fault it brings in, not for one main has too, and not on half an answer', () => {
  const has = (...names) => said({ metadata: { vulnerabilities: { total: names.length } }, vulnerabilities: Object.fromEntries(names.map((name) => [name, { name, severity: 'high', fixAvailable: name === 'ws' }])) });
  expect(brought(has('vite', 'ws'), has('vite'))).toEqual(['ws (high)']);
  expect(brought(has('vite'), has('vite', 'ws'))).toEqual([]);
  expect(brought(has('vite'), said({ message: 'ENOTFOUND' }))).toEqual([]);
});

describe('orient', () => {
  it('takes no answer for "not read", also one that came while it stood still itself: Node gives an empty one then, and no error', async () => {
    expect(await out('echo', ['main is here'])).toBe('main is here');
    await expect(out('sleep', ['5'], 0.1)).rejects.toThrow('sleep 5 gave no answer in 0.1 s');
    const asked = out('echo', ['main is here'], 0.1);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    await expect(asked).rejects.toThrow('gave no answer');
  });
});
