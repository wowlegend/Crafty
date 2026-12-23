import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FRONTEND = resolve(HERE, '../..');

// M6 #20: the dead blind-rubber-stamp removed. `npm test` was already repointed to real vitest (locked by
// m1-bugfix-gates), and the only remaining reference to the superseded browser rubber-stamp was the
// non-default `test:swarm` script -> the file + that script are gone (the real visual gate supersedes it).
describe('M6 #20 dead rubber-stamp removed', () => {
  it('test_swarm.js no longer exists', () => {
    expect(existsSync(resolve(FRONTEND, 'test_swarm.js'))).toBe(false);
  });

});

