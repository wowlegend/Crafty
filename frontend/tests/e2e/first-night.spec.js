// The First Night's beats (a) and (b), and the count of every beat. The beats and their instrument are in
// tests/e2e/_firstNightBeats.js, which says why they are spread over four spec files; each test() call stands here,
// since Playwright files a test under the file the call stands in.
import { test } from './_fixtures.js';
import { beatTests, EVERY_BEAT, everyBeat } from './_firstNightBeats.js';

// A QUARTER-SIZE CANVAS: the beats read the store, the scene graph and the DOM, never a pixel, and on CI's software
// renderer a full frame starved the page past the beats' budget (82647040: "the page did not answer in 5 s").
test.use({ e2eDprCap: 0.25 });

for (const { name, fn, use } of beatTests(import.meta.url)) {
  if (use) test.describe('a fresh profile', () => { test.use(use); test(name, fn); });
  else test(name, fn);
}

test(EVERY_BEAT, everyBeat);
