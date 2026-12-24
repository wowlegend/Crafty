// scripts/ci/bundle-budget.mjs over a build of a few small files: what it holds a landing for, and what it only says.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../scripts/ci/bundle-budget.mjs', import.meta.url));
const BUILD = {
  'assets/index-a.js': 'addEventListener("keydown",f)', 'assets/three.webgpu-b.js': '"WGSLNodeBuilder:";"TSL: Invalid layout type."', 'assets/postprocessing-c.js': '"GodRaysMaterial";"BrightnessContrastEffect"',
  'assets/GameScene-d.js': 'import"./three-e.js";import"./rapier-f.js";import"./r3f-g.js";', 'assets/three-e.js': '1', 'assets/rapier-f.js': '1', 'assets/r3f-g.js': '1', 'assets/rapier-h.wasm': '1',
  'index.html': '<script type="module" src="/assets/index-a.js"></script><link href="/assets/rapier-h.wasm">',
};
const OFFLINE = ['/', '/assets/three.webgpu-b.js', '/assets/postprocessing-c.js', '/assets/rapier-h.wasm'];
const judged = (change = {}, offline = OFFLINE) => {
  const dir = mkdtempSync(join(tmpdir(), 'budget-'));
  try {
    mkdirSync(join(dir, 'assets'));
    for (const [f, text] of Object.entries({ ...BUILD, 'sw.js': `self.__CRAFTY_SW__ = ${JSON.stringify({ precache: offline })};\n`, ...change })) writeFileSync(join(dir, f), text);
    const { status, stderr } = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, BUNDLE_BUDGET_DIR: dir }, encoding: 'utf8' });
    return { status, stderr };
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

it('holds a landing whose build would not start offline or has the test bridge in it, and none for what it weighs', () => {
  const heavy = judged({ 'assets/index-a.js': `${BUILD['assets/index-a.js']}//${'x'.repeat(800_000)}` });
  expect(heavy.stderr).toContain('EXCEEDS budget');
  expect(heavy.status).toBe(0);
  for (const [what, said, ...how] of [
    ['WebGPU not in the offline copy', 'the offline copy lacks "WGSLNodeBuilder:"', {}, OFFLINE.filter((f) => !f.includes('webgpu'))],
    ['nor the physics', 'rapier wasm: want one', {}, OFFLINE.filter((f) => !f.includes('wasm'))],
    ['the bridge', 'sets window.__craftyTest in GameScene-d.js', { 'assets/GameScene-d.js': `${BUILD['assets/GameScene-d.js']}window.__craftyTest={}` }],
    ['one of its hooks', 'the production build registers readFight', { 'assets/index-a.js': `${BUILD['assets/index-a.js']};r("readFight",g)` }],
  ]) {
    const { status, stderr } = judged(...how);
    expect(stderr, what).toContain(said);
    expect(status, what).toBe(1);
  }
});
