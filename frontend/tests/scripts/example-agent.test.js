// public/agents/play.mjs, which anybody may take home and start: it has to begin whatever its file is called there and wherever it lies.
import { expect, it, onTestFinished } from 'vitest';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** The first thing it says, with no server to answer it; '' when it ends without a word. */
function said(path) {
  const it = spawn(process.execPath, [path], { env: { ...process.env, CRAFTY_KEY: 'x', CRAFTY_AT: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'inherit'] });
  onTestFinished(() => { it.kill('SIGKILL'); });
  return new Promise((done) => { it.stdout.once('data', (words) => done(String(words))); it.once('exit', () => done('')); });
}

it('plays under the name a browser gives a second copy, and from a folder that is a link', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'there'));
  symlinkSync(join(dir, 'there'), join(dir, 'here'));
  copyFileSync(resolve(import.meta.dirname, '../../public/agents/play.mjs'), join(dir, 'there', 'play (1).mjs'));
  expect(await said(join(dir, 'here', 'play (1).mjs'))).toMatch(/fetch failed/);
});
