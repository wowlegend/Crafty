import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { HALF_CYCLE_UNITS, GAME_UNITS_PER_SECOND } from '../../src/game/dayNight.js';
import { diagInit, diagDump } from './_diagTimeline.js';

test.beforeEach(async ({ page }) => { await page.addInitScript(diagInit); });
test.afterEach(async ({ page }, info) => { await diagDump(page, `${info.title.slice(0, 40)} #${info.retry} ${info.status}`); });

// THE DUSK WARNING: ONCE PER DUSK, CLEAR OF THE DIAL, IN THE PLAYER'S LANGUAGE (STATUS G-ledger 38/a; the HUD lane's
// task script, A4). The day clock is set just short of the dusk window and left to RUN into it at its real rate (the
// watcher polls once a second); every toast the HUD adds is logged by a MutationObserver from before the edge, so a
// warning that came and went between two reads is still counted. Then the game is taken through a night (which
// re-arms the watcher), switched to zh-CN, and brought to the next dusk.
//   1. exactly one dusk toast in the window, and none of anything else carrying the dusk key;
//   2. the toast's box does not intersect the day-phase dial's;
//   3. in zh-CN the next dusk's toast reads the Chinese string, once.
// COUNTED IN THE CLOCK'S OWN TICKS, not wall seconds. The clock (game/useDayNightClock.js) and the watcher (ui/DuskWarning.jsx)
// are each a 1 s setInterval, and a page whose thread is held runs each once when it frees, so they keep step with each
// other and not with the wall: on CI's software renderer under the WebGPU renderer that thread was held up to 20 s, the
// 20 s wait for the first warning ran out with the clock short of the edge, and a 2.5 s night passed with no poll to
// re-arm the watcher (DECISIONS 2026-12-06 item 589). So the warning is judged once the clock has run TICKS_TO_WARN ticks
// into the window (the watcher has polled in it by then), a second warning is looked for over TICKS_HELD more ticks, and
// the night lasts TICKS_HELD ticks.
// NOT RUN LOCALLY (no local e2e): its browser mutants (the dedupe off and the watcher fired twice; the stack back over the
// dial) are argued from tests/gates/notification-channel-gates.test.jsx and the jsdom cases there.

const DUSK_EDGE = HALF_CYCLE_UNITS * 0.82; // dayPhase.isDuskApproaching: the last 18% of the day half
/** Clock ticks past the edge by which the warning must have shown: the watcher polls once a tick, so two polls in the window. */
const TICKS_TO_WARN = 3;
/** Clock ticks still in the window over which a second warning would land (the 6 s this case waited at the clock's own
 *  rate), and the ticks a night lasts, over which the watcher polls at night and re-arms. */
const TICKS_HELD = 6;
/** A SETUP guard only, on wall time: a clock that cannot run this far in it is not running (paused, frozen, not built). */
const CLOCK_GUARD_MS = 180000;

/** Log every toast added to the page from now on: [{ key, text, at }]. */
const installToastLog = (page) => page.evaluate(() => {
  const log = [];
  window.__toastLog = log;
  new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        const toasts = n.matches('[data-testid="notification"]') ? [n] : [...n.querySelectorAll('[data-testid="notification"]')];
        for (const el of toasts) log.push({ key: el.getAttribute('data-notification-key'), text: el.textContent, at: performance.now() });
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
});

const duskToasts = (page) => page.evaluate(() => window.__toastLog.filter((x) => x.key === 'notice.dusk'));

const readClock = (page) => page.evaluate(() => ({ gameTime: window.useGameStore.getState().gameTime, isDay: window.useGameStore.getState().isDay }));

/** Wait until the day clock reads at least `units`, else SETUP naming where it stood. */
const clockTo = (page, units, why) => expect.poll(async () => (await readClock(page)).gameTime,
  { timeout: CLOCK_GUARD_MS, message: `SETUP: the day clock never ran to ${units} ${why}` }).toBeGreaterThanOrEqual(units);

/** Wait until more than `count` dusk toasts were logged, or the clock has run TICKS_TO_WARN ticks past `edge`; then the
 *  toasts and the clock, so a missing warning is judged with the ticks it had. */
async function warnedBy(page, count, edge) {
  const by = edge + TICKS_TO_WARN * GAME_UNITS_PER_SECOND;
  await expect.poll(async () => (await duskToasts(page)).length > count || (await readClock(page)).gameTime >= by,
    { timeout: CLOCK_GUARD_MS, message: `SETUP: the day clock never ran to ${by}, ${TICKS_TO_WARN} ticks past the dusk edge` }).toBe(true);
  return { toasts: await duskToasts(page), clock: await readClock(page) };
}

/** Put the clock `units` before the dusk edge of the day half starting at `dayStart`, then let it run into the window. */
const toDusk = (page, dayStart) => page.evaluate(({ at }) => {
  window.useGameStore.setState({ gameTime: at, isDay: true });
}, { at: dayStart + DUSK_EDGE - 8 });

test('the dusk warning shows once, clear of the dial, and in Chinese with zh-CN selected', async ({ page }) => {
  test.setTimeout(300000);
  await bootDev(page);
  await startPlayActive(page);
  await expect.poll(() => page.evaluate(() => !!document.querySelector('[data-testid="day-phase-dial"]')),
    { timeout: 30000, message: 'SETUP: the HUD (and its dial) is not on screen' }).toBe(true);
  await installToastLog(page);

  await toDusk(page, 0);
  const first = await warnedBy(page, 0, DUSK_EDGE);
  expect(first.toasts.length, `no dusk toast ${TICKS_TO_WARN} clock ticks past the edge: clock ${JSON.stringify(first.clock)}`).toBeGreaterThan(0);
  const boxes = await page.evaluate(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom }; };
    return { toast: r('[data-notification-key="notice.dusk"]'), dial: r('[data-testid="day-phase-dial"]'), clock: window.useGameStore.getState().gameTime };
  });
  await clockTo(page, boxes.clock + TICKS_HELD * GAME_UNITS_PER_SECOND, 'inside the window'); // a second warning would land here
  const en = await duskToasts(page);
  const state = await page.evaluate(() => ({ gameTime: window.useGameStore.getState().gameTime, isDay: window.useGameStore.getState().isDay }));
  console.log(`dusk-warning en: ${en.length} dusk toast(s) ${JSON.stringify(en.map((x) => x.text))}; boxes ${JSON.stringify(boxes)}; clock now ${JSON.stringify(state)}`);
  expect(state.isDay, `SETUP: the clock left the day before the window was watched (${JSON.stringify(state)})`).toBe(true);
  expect(en.map((x) => x.text)).toEqual([STRINGS.en['notice.dusk']]);
  expect(boxes.toast && boxes.dial, `SETUP: the toast or the dial was not on screen: ${JSON.stringify(boxes)}`).toBeTruthy();
  const hit = !(boxes.toast.right <= boxes.dial.x || boxes.dial.right <= boxes.toast.x || boxes.toast.bottom <= boxes.dial.y || boxes.dial.bottom <= boxes.toast.y);
  expect(hit, `the dusk toast covers the day-phase dial: ${JSON.stringify(boxes)}`).toBe(false);

  // A night re-arms the watcher; then zh-CN and the next day's dusk.
  await page.evaluate((night) => window.useGameStore.setState({ gameTime: night, isDay: false }), HALF_CYCLE_UNITS * 1.5);
  await clockTo(page, HALF_CYCLE_UNITS * 1.5 + TICKS_HELD * GAME_UNITS_PER_SECOND, 'through the night');
  await page.evaluate(() => window.useGameStore.getState().setLocale('zh-CN'));
  await toDusk(page, HALF_CYCLE_UNITS * 2);
  const second = await warnedBy(page, en.length, HALF_CYCLE_UNITS * 2 + DUSK_EDGE);
  expect(second.toasts.length, `no second dusk toast ${TICKS_TO_WARN} clock ticks past the next edge, after a night: clock ${JSON.stringify(second.clock)}`)
    .toBeGreaterThan(en.length);
  await clockTo(page, second.clock.gameTime + TICKS_HELD * GAME_UNITS_PER_SECOND, 'inside the second window');
  const all = await duskToasts(page);
  console.log(`dusk-warning zh-CN: ${all.length - en.length} dusk toast(s) ${JSON.stringify(all.slice(en.length).map((x) => x.text))}`);
  expect(all.slice(en.length).map((x) => x.text)).toEqual([STRINGS['zh-CN']['notice.dusk']]);
});
