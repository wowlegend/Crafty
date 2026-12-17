// The First Night's beats (e) captain and (f) respawn; the beats and their instrument are in tests/e2e/_firstNightBeats.js.
import { test } from './_fixtures.js';
import { beatTests } from './_firstNightBeats.js';

for (const { name, fn, use, skip } of beatTests(import.meta.url)) {
  if (skip) test.skip(name, fn);
  else if (use) test.describe('a fresh profile', () => { test.use(use); test(name, fn); });
  else test(name, fn);
}
