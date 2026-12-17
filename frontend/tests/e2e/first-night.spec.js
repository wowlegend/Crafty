// The First Night's beats (a) and (b), and the count of every beat. The beats and their instrument are in
// tests/e2e/_firstNightBeats.js, which says why they are spread over four spec files; each test() call stands here,
// since Playwright files a test under the file the call stands in.
import { test } from './_fixtures.js';
import { beatTests, DENOMINATOR, denominator } from './_firstNightBeats.js';

for (const { name, fn, use, skip } of beatTests(import.meta.url)) {
  if (skip) test.skip(name, fn);
  else if (use) test.describe('a fresh profile', () => { test.use(use); test(name, fn); });
  else test(name, fn);
}

test(DENOMINATOR, denominator);
