// Every listener or effect that threw while a test's page ran (src/game/isolatedEffects.ts prints each), over every load of it. The rest of the game goes
// on without one that throws, so nothing else would say. This only listens: a call into the page counts there as a press of the player's, and starts its
// music. Tested in tests/gates/isolated-failures-gates.test.jsx.

/** What src/game/isolatedEffects.ts prints first on a failure's console.error line. */
export const ISOLATED_PREFIX = 'isolated failure in ';

/** The module that reports: a game page that fetched it has the instrument. */
export const PRODUCER_PATH = '/src/game/isolatedEffects.ts';

/** The module script an HTML page loads (`<script type="module" src="...">`), or null: the game's entry, from index.html. */
export function gameEntryOf(html) {
  const m = /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["']/i.exec(String(html));
  return m ? m[1] : null;
}

const pathOf = (url) => {
  try {
    return new URL(url).pathname;
  } catch {
    return null; // not a URL with a path (data:, blob:)
  }
};

/** One test's tracker. `onConsole(type, text)` takes what the page prints and `onRequest(url)` what it asks for; `verdict(title)` is the line to print
 *  and the error to end with, or null. A page of the game that never fetched the module that reports is unread, which fails too.
 *  @param {string|null} gameEntry  the entry's path, from gameEntryOf(index.html) */
export function isolatedFailureTracker(gameEntry, producerPath = PRODUCER_PATH) {
  const failures = [];
  let loads = 0;
  let gamePage = false;
  return {
    onConsole(type, text) {
      if (type !== 'error' || typeof text !== 'string' || !text.startsWith(ISOLATED_PREFIX)) return;
      failures.push(text.slice(ISOLATED_PREFIX.length).split('\n')[0]);
    },
    onRequest(url) {
      const path = pathOf(url);
      if (path === null) return;
      if (gameEntry && path === gameEntry) gamePage = true;
      if (path === producerPath) loads++;
    },
    verdict(title) {
      const t = String(title).slice(0, 60);
      if (!gameEntry) {
        return { line: `[isolated-failures] unread: no game entry · ${t}`, problem: 'There is no game entry (index.html names no module script), so the isolated-failure check cannot tell a game page (tests/e2e/_isolatedFailures.js gameEntryOf).' };
      }
      if (failures.length) {
        return {
          line: `[isolated-failures] ${failures.length} over ${loads} page load(s) · ${t}`,
          problem: `${failures.length} isolated failure(s) while this test ran (over ${loads} page load(s)), the last: ${failures[failures.length - 1]}. A reactor or effect threw and the game carried on; the console has each one (src/game/isolatedEffects.ts).`,
        };
      }
      if (loads > 0) return { line: `[isolated-failures] 0 over ${loads} page load(s) · ${t}`, problem: null };
      if (gamePage) {
        return {
          line: `[isolated-failures] unread: the game page loaded and its reporting module never loaded · ${t}`,
          problem: `The game page loaded (${gameEntry} was requested) and ${producerPath} never loaded, so nothing saw whether a reactor threw: an unread page is not a pass.`,
        };
      }
      return { line: `[isolated-failures] not a game page (${gameEntry} was never requested) · ${t}`, problem: null };
    },
  };
}
