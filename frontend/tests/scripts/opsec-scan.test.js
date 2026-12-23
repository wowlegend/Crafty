// The public-repo OPSEC gate's own selftest.
//
// Mutation-Proof: deleting the `home-path` rule from RULES left "detects a home path" RED
// ("expected 0 to be 1"); widening that rule's negative lookahead to also exempt a normal username left
// the same row RED; and removing the EXEMPT list made the self-exemption row RED (the scanner reports
// its own pattern table). Disjoint failures per mutation. Restored from a cp backup.
//
// DRIVEN, NOT GREPPED: scanText/verdict are exported so this runs the real matcher on synthetic text
// where the answer is known by construction, rather than asserting the source contains a regex.
//
// WHAT THIS DOES NOT CHECK: history already pushed, untracked files, or anything a third-party bot
// publishes on your behalf (Vercel's PR comment embeds the team slug and project id — outside this
// repo's control). It also deliberately does not flag the operator's first name; see the module header.
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, symlinkSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanText, verdict, RULES, EXEMPT, PRIVATE_NAMES, readForScan } from '../../scripts/ci/opsec-scan.mjs';
import { fixtureGit, fixtureGitWith, isolatedGitEnv } from './_isolatedGit.js';

const SCANNER = resolve(dirname(fileURLToPath(import.meta.url)), '../../scripts/ci/opsec-scan.mjs');

const ids = (f) => f.map((x) => x.rule).sort();

describe('opsec-scan — what it must refuse', () => {
  it('detects a home path, the case that actually happened', () => {
    // A third-party statusline tool injected exactly this into a TRACKED .claude/settings.json.
    const f = scanText('"command": "/Users/someone/.vibe-island/bin/chain"', 'x.json');
    expect(f.length).toBe(1);
    expect(f[0].rule).toBe('home-path');
  });

  it('detects a linux home path too', () => {
    expect(ids(scanText('/home/alice/secrets/x', 'x.sh'))).toEqual(['home-path']);
  });

  it('detects credential shapes', () => {
    expect(ids(scanText('ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 'a'))).toEqual(['secret']);
    expect(ids(scanText('AKIAIOSFODNN7EXAMPLE', 'a'))).toEqual(['secret']);
    const tail = 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z';
    for (const key of [`sk-ant-api03-${tail}`, `sk-proj-${tail}`, `sk_${'0a1b'.repeat(12)}`, `hf_${tail}`, `gho_${tail}`, `ghs_${tail}`]) expect(ids(scanText(`KEY=${key}`, 'a')), key).toEqual(['secret']);
    expect(ids(scanText('task-cards-and-other-long-hyphenated-words', 'a'))).toEqual([]);
    expect(ids(scanText('-----BEGIN RSA PRIVATE KEY-----', 'a'))).toEqual(['secret']);
  });

  it('detects the private name in any letter case', () => {
    const [name] = PRIVATE_NAMES;
    for (const n of [name, name.toLowerCase(), name.toUpperCase()]) expect(ids(scanText(`made for ${n}`, 'a')), 'a case of it').toEqual(['child-name']);
  });

  it('detects agent attribution as a LINE-INITIAL trailer', () => {
    expect(ids(scanText('Co-Authored-By: Claude <x>', 'a'))).toEqual(['agent-attribution']);
    expect(ids(scanText('feat: thing\n\nCo-Authored-By: Claude <x>', 'a'))).toEqual(['agent-attribution']);
  });

  // THE ALLOW CASE, one match away from denying. Unanchored, this rule fired on all six places the repo
  // DOCUMENTS the ban and on zero real attributions — a gate reporting a violation by the people obeying
  // it. Prose about a trailer is never line-initial; the trailer always is.
  it('does NOT flag prose that FORBIDS the footer', () => {
    expect(scanText('- NO "Generated with" / "Co-Authored-By: Claude" footer.', 'CLAUDE.md')).toHaveLength(0);
    expect(scanText('No `Generated with`/`Co-Authored-By: Claude` lines.', 'plan.md')).toHaveLength(0);
  });

  // A home path inside a COMMENT is published exactly as loudly as one in code, so unlike gate-shape
  // this scanner must NOT strip comments. If it ever starts to, this row goes red.
  it('flags a home path in a COMMENT — publication does not care about syntax', () => {
    expect(ids(scanText('// see /Users/someone/Code/thing', 'a.js'))).toEqual(['home-path']);
  });
});

describe('opsec-scan — what it must NOT refuse, so it stays enforceable', () => {
  // Every one of these is a FALSE-POSITIVE guard. A gate that cries wolf gets bypassed, and a bypassed
  // gate on a publish boundary is worse than none.
  it('does not flag CI runner paths — those are not an operator machine', () => {
    expect(scanText('/home/runner/work/Crafty/Crafty/frontend', 'ci.yml')).toHaveLength(0);
  });

  it('does not flag relative or project-relative paths', () => {
    expect(scanText('./frontend/src/x.js and ${CLAUDE_PROJECT_DIR}/.claude/h.cjs', 'a')).toHaveLength(0);
  });

  it('does not flag the operator FIRST NAME — ~196 files use it as design attribution', () => {
    expect(scanText('export const WINDUP_MS = 380; // Kevin FEEL #50 tunable', 'a.js')).toHaveLength(0);
  });

  it('does not flag an ordinary hex colour that merely looks like an acronym', () => {
    expect(scanText("color: '#CCFF33',", 'a.jsx')).toHaveLength(0);
  });
});

describe('opsec-scan — verdict shape', () => {
  it('BLOCKS on a finding and names the irreversibility', () => {
    const v = verdict(scanText('/Users/someone/x', 'a'), 1);
    expect(v.code).toBe(1);
    expect(v.line).toMatch(/force-push does NOT erase history/);
  });

  it('passes clean and emits the DENOMINATOR', () => {
    const v = verdict([], 12);
    expect(v.code).toBe(0);
    expect(v.line).toMatch(/12 file\(s\) scanned/);
  });

  // An empty STAGE is legitimately empty, so it reports SKIPPED rather than claiming a clean scan —
  // "scanned nothing" and "found nothing" must not read identically (R3a).
  it('reports SKIPPED, not a pass, when nothing was scanned', () => {
    const v = verdict([], 0);
    expect(v.skipped).toBe(true);
    expect(v.line).toMatch(/SKIPPED, not a pass/);
  });

  // `--all` reads every tracked file, so 0 means the scan read nothing it was meant to. The commit, the push and CI
  // all call `--all`, and a SKIPPED exit 0 there would pass the publish gate over an empty denominator.
  it('under --all, 0 files scanned is COULD NOT SCAN, exit 3, never SKIPPED', () => {
    const v = verdict([], 0, { all: true });
    expect(v.code).toBe(3);
    expect(v.skipped).toBeUndefined();
    expect(v.line).toMatch(/COULD NOT SCAN/);
  });
});

describe('opsec-scan — the CLI over a tracked tree: no file keeps a home path', () => {
  // DRIVEN: the real CLI runs in a throwaway git repo, so what is asserted is what the commit, the push and CI
  // run (each calls `--all`), not a function the CLI might stop calling. A per-file allowance (a ledger file, or a
  // `--write` that freezes whatever the tree holds) would let a leak in an allowed file pass; two cases guard one each.
  const dirs = [];
  afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
  // Assembled at runtime so this file never holds the literal.
  const home = ['', 'Users', 'someone', 'Code', 'elsewhere', 'notes.md'].join('/');
  const ledgerPath = (dir) => join(dir, 'frontend', 'tests', 'gates', '.opsec-ledger.json');
  // A fixed identity and date, so the fixture commit needs nothing from the caller's git config.
  const who = 'fixture';
  const at = '1780000000 +0000';
  const IDENTITY = {
    GIT_AUTHOR_NAME: who, GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_AUTHOR_DATE: at,
    GIT_COMMITTER_NAME: who, GIT_COMMITTER_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_DATE: at,
  };

  function emptyRepo() {
    const dir = mkdtempSync(join(tmpdir(), 'crafty-opsec-cli-'));
    dirs.push(dir);
    fixtureGit(dir, 'init', '-q');
    return dir;
  }
  // COMMITTED, not only staged: in a repo with no commit `git diff --cached` lists every staged file, so a staged-only
  // fixture reads the same under `--all` (`git ls-files`) and under the staged scan, and a CLI that ignored `--all`
  // passed every case here.
  function repoWith(text) {
    const dir = emptyRepo();
    writeFileSync(join(dir, 'notes.md'), `${text}\n`);
    fixtureGit(dir, 'add', 'notes.md');
    fixtureGitWith(dir, IDENTITY, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'fixture');
    return dir;
  }
  const run = (dir, ...args) => spawnSync(process.execPath, [SCANNER, ...args], { cwd: dir, encoding: 'utf8', env: isolatedGitEnv() });
  const scan = (dir, ...args) => run(dir, '--all', ...args);

  it('positive control: a tracked file with a relative path scans clean, and the denominator is 1', () => {
    const r = scan(repoWith('see docs/elsewhere/notes.md'));
    expect(r.stdout).toMatch(/1 file\(s\) scanned/);
    expect(r.status).toBe(0);
  });

  it('a tracked file holding a home path blocks, naming the file, line and rule', () => {
    const r = scan(repoWith(home));
    expect(r.stdout).toMatch(/notes\.md:1 {2}\[home-path\]/);
    expect(r.status).toBe(1);
  });

  it('a ledger allowing that file its home path does not let it pass', () => {
    const dir = repoWith(home);
    mkdirSync(dirname(ledgerPath(dir)), { recursive: true });
    writeFileSync(ledgerPath(dir), JSON.stringify({ files: { 'notes.md': 1 } }));
    const r = scan(dir);
    expect(r.stdout).toMatch(/notes\.md:1 {2}\[home-path\]/);
    expect(r.status).toBe(1);
  });

  it('--write cannot freeze a home path into an allowance: it still blocks and writes no ledger', () => {
    const dir = repoWith(home);
    // The ledger's directory exists, so a scanner that still writes one can: without it the write would throw,
    // exit 1 and leave no file, which reads exactly like a refusal.
    mkdirSync(dirname(ledgerPath(dir)), { recursive: true });
    const r = scan(dir, '--write');
    expect(r.stdout).toMatch(/notes\.md:1 {2}\[home-path\]/);
    expect(r.status).toBe(1);
    expect(existsSync(ledgerPath(dir))).toBe(false);
  });

  // The two modes differ only in WHICH files they read, so this case reads one answer from each: the committed
  // notes.md holds a home path and a staged clean.md does not. Only --all reaches the committed file.
  it('--all scans every tracked file; without it only the staged files are scanned', () => {
    const dir = repoWith(home);
    writeFileSync(join(dir, 'clean.md'), 'see docs/elsewhere/notes.md\n');
    fixtureGit(dir, 'add', 'clean.md');
    const all = scan(dir);
    expect(all.stdout).toMatch(/2 file\(s\) scanned/);
    expect(all.stdout).toMatch(/notes\.md:1 {2}\[home-path\]/);
    expect(all.status).toBe(1);
    const staged = run(dir);
    expect(staged.stdout).toMatch(/1 file\(s\) scanned, 0 finding\(s\)/);
    expect(staged.status).toBe(0);
  });

  it('--all over a repo with no tracked file exits 3, not a SKIPPED 0', () => {
    const r = scan(emptyRepo());
    expect(r.stdout).toMatch(/COULD NOT SCAN/);
    expect(r.status).toBe(3);
  });

  // The allow case one flag away: an empty STAGE is legitimately empty, so the staged scan still skips with 0.
  it('the staged scan with nothing staged still reports SKIPPED and exits 0', () => {
    const r = run(repoWith('see docs/elsewhere/notes.md'));
    expect(r.stdout).toMatch(/SKIPPED, not a pass/);
    expect(r.status).toBe(0);
  });
});

describe('opsec-scan — a SYMLINK is scanned by its target string, never followed (U3)', () => {
  // A committed symlink publishes its TARGET STRING — that is what GitHub stores and shows. The CLI used to
  // `existsSync` then `statSync`, which FOLLOW the link: a link to an operator home path whose target is absent
  // (or a directory) was skipped, and a link to a file was scanned as that file's text. Neither is what ships.
  // Mutation-Proof: `lstatSync` -> `statSync` in readForScan -> the dangling-link and link-to-file rows RED.
  const dir = mkdtempSync(join(tmpdir(), 'crafty-opsec-link-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // Assembled at runtime so this file never holds the literal.
  const home = ['', 'Users', 'someone', 'Code', 'elsewhere', 'notes.md'].join('/');

  it('positive control: a regular file holding a home path is a finding', () => {
    const p = join(dir, 'plain.md');
    writeFileSync(p, `${home}\n`);
    expect(ids(scanText(readForScan(p), 'plain.md'))).toEqual(['home-path']);
  });

  it('a symlink whose target matches the home-path rule is a finding (the target need not exist)', () => {
    const link = join(dir, 'dangling-link');
    symlinkSync(home, link);
    expect(readForScan(link)).toBe(home);
    expect(ids(scanText(readForScan(link), 'link'))).toEqual(['home-path']);
  });

  it('a symlink to a FILE is read as its target string, not the file text', () => {
    const target = join(dir, 'target.md');
    writeFileSync(target, `${home}\n`); // the TEXT would be a finding; the link's target string is not
    const link = join(dir, 'to-file-link');
    symlinkSync('target.md', link);
    expect(readForScan(link)).toBe('target.md');
    expect(scanText(readForScan(link), 'link')).toEqual([]);
  });

  it('allow case, one token away: a symlink to a NESTED relative path is no finding', () => {
    const link = join(dir, 'CLAUDE.md');
    symlinkSync('docs/nested/target.md', link);
    expect(readForScan(link)).toBe('docs/nested/target.md');
    expect(scanText(readForScan(link), 'CLAUDE.md')).toEqual([]);
  });

  it('a directory, or a file with a NUL byte, is not scanned (null)', () => {
    mkdirSync(join(dir, 'sub'));
    expect(readForScan(join(dir, 'sub'))).toBeNull();
    writeFileSync(join(dir, 'bin.dat'), 'a\u0000b');
    expect(readForScan(join(dir, 'bin.dat'))).toBeNull();
    expect(readForScan(join(dir, 'absent'))).toBeNull();
  });
});

describe('opsec-scan — the exemptions are gated (R10)', () => {
  // Three entries, each with the SAME structural reason rather than an ad-hoc pass: a scanner cannot
  // scan its own pattern table or its own synthetic fixtures without reporting itself, and the .local
  // file is the designated home for the machine-specific values this gate pushes people toward. A FOURTH
  // entry is a real carve-out and fails here — which is the point, since a gate's exception is where the
  // next defect lives. Learned the hard way: this gate blocked its own first push on its own fixtures.
  it('exempts exactly three paths, each for a structural reason', () => {
    expect([...EXEMPT].sort()).toEqual([
      '.claude/settings.local.json',
      'frontend/scripts/ci/opsec-scan.mjs',
      'frontend/tests/scripts/opsec-scan.test.js',
    ]);
  });

  it('every rule states WHY and a FIX — a finding nobody can act on gets ignored', () => {
    for (const r of RULES) {
      expect(r.why, `${r.id} has no why`).toBeTruthy();
      expect(r.fix, `${r.id} has no fix`).toBeTruthy();
      expect(r.severity).toBe('BLOCK');
    }
  });
});
