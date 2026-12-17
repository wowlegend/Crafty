import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NIGHT_STRINGS } from '../../src/night/nightStrings.js';
import { CREATURE_STRINGS } from '../../src/i18n/creatureStrings.js';

// THE DEAD-KEY SCRIPT READS THE TABLE THE KEY-RESOLUTION GATE READS. tests/i18n/key-resolution.test.js merges the night
// chunk's and the creature chunk's lines into STRINGS before it classifies, and tells a red reader to confirm with
// scripts/ci/i18n-dead-keys.mjs: a script that read STRINGS alone could not list a dead night line the gate names. Run
// as its own node process, as a person runs it, so this module's merged STRINGS cannot stand in for the script's.
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const scriptKeys = () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  "const m = await import('./scripts/ci/i18n-dead-keys.mjs'); const r = m.report();"
  + " console.log(JSON.stringify({ keys: r.keys, night: m.homeOf(Object.keys((await import('./src/night/nightStrings.js')).NIGHT_STRINGS.en)[0]) }));"],
{ cwd: APP, encoding: 'utf8' }));

describe('i18n-dead-keys.mjs', () => {
  it('classifies the table with the night and creature lines merged in, and names a night line\'s own file', () => {
    const { keys, night } = scriptKeys();
    const chunks = [...Object.keys(NIGHT_STRINGS.en), ...Object.keys(CREATURE_STRINGS.en)];
    expect(chunks.length, 'SETUP: the chunk tables hold no line').toBeGreaterThan(0);
    expect(chunks.filter((k) => !keys.includes(k)), 'a chunk line the script does not classify').toEqual([]);
    expect(night).toBe('src/night/nightStrings.js');
  });
});
