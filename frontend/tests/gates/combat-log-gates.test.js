// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement } from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// THE RING BUFFER WAS ASSERTED BY GREPPING FOR `.slice(-`.
//
// That match is satisfied by a slice with the wrong N, a slice applied to the wrong array, a slice whose
// result is discarded, or the string appearing in a comment — and it is NOT satisfied by a correct cap
// written any other way. The cap is the whole point of a log ticker: without it, a long fight walks the feed up
// the screen. That is renderable, so render it and COUNT THE LINES.
//
// THE LOG HOLDS WHAT THE TOASTS NO LONGER SHOW. It drew the toast stack's live list, so every notice showed twice at
// once (the dusk warning top right and bottom left on the real-GPU dragon frames). A notice is now in the log only
// after it leaves the live list, for LOG_MS (item D+1). The tests drive that departure: a render with the notices
// live, then a rerender without them.
//
// The desktop/touch split matters here too: the log is a keyboard's, and touch draws none, since the joystick and the
// tray hold the left edge (DECISIONS 2026-10-29 item 92).
vi.mock('../../src/input/touchDevice', () => ({ isTouchUIMode: vi.fn(() => false), isTouchDevice: vi.fn(() => false) }));
vi.mock('../../src/devtest/captureMode', () => ({ isCaptureMode: vi.fn(() => false) }));
import { isTouchUIMode } from '../../src/input/touchDevice';
import { isCaptureMode } from '../../src/devtest/captureMode';
import { CombatLog, nextLog, LOG_MS, LOG_CAP } from '../../src/ui/CombatLog.jsx';

const HERE = dirname(fileURLToPath(import.meta.url));

/** n notifications, each with a findable text, oldest first — so a HEAD slice and a TAIL slice differ. */
const feed = (n) => Array.from({ length: n }, (_, i) => ({ id: i, type: 'info', text: `event-${i}` }));

/** Every rendered line, in DOM order. Anchored to the text nodes the component actually emits. */
const renderedLines = (container) =>
  [...container.querySelectorAll('span')].map((el) => el.textContent).filter((t) => /^event-\d+$/.test(t));

/** Render with `live` up, then let every one of them leave (their toasts' end): the log's input. */
const departed = (live) => {
  const view = render(createElement(CombatLog, { notifications: live }));
  act(() => view.rerender(createElement(CombatLog, { notifications: [] })));
  return view;
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  isTouchUIMode.mockReturnValue(false);
  isCaptureMode.mockReturnValue(false);
});

describe('combat log — once per notice, after its toast', () => {
  it('draws nothing while a notice is live, shows it once it leaves, and lets it go LOG_MS later', () => {
    const { container, rerender } = render(createElement(CombatLog, { notifications: feed(2) }));
    expect(renderedLines(container), 'the log repeats a notice its toast is still showing').toEqual([]);
    act(() => rerender(createElement(CombatLog, { notifications: [] })));
    expect(renderedLines(container), 'a notice that left the toasts never reached the log').toEqual(['event-0', 'event-1']);
    act(() => { vi.advanceTimersByTime(LOG_MS - 100); });
    expect(renderedLines(container), 'the log let the notices go early').toEqual(['event-0', 'event-1']);
    act(() => { vi.advanceTimersByTime(200); });
    expect(container.textContent, 'the log never empties on its own').toBe('');
  });

  it('keeps a notice that is still live out while an older one shows', () => {
    const live = feed(2);
    const { container, rerender } = render(createElement(CombatLog, { notifications: live }));
    act(() => rerender(createElement(CombatLog, { notifications: [live[1]] })));
    expect(renderedLines(container)).toEqual(['event-0']);
  });
});

describe('combat log — the ring buffer, driven rather than grepped', () => {
  it('caps at LOG_CAP lines on desktop no matter how long the fight is', () => {
    const { container } = departed(feed(50));
    expect(LOG_CAP).toBe(8);
    expect(renderedLines(container).length, 'the feed is not capped — a long fight walks it up the screen').toBe(LOG_CAP);
  });

  it('keeps the NEWEST entries, not the oldest', () => {
    const { container } = departed(feed(50));
    expect(renderedLines(container)).toEqual([
      'event-42', 'event-43', 'event-44', 'event-45', 'event-46', 'event-47', 'event-48', 'event-49',
    ]);
  });

  it('draws nothing on touch, where the joystick and the tray hold the left edge', () => {
    isTouchUIMode.mockReturnValue(true);
    const { container } = departed(feed(50));
    expect(renderedLines(container), 'a combat log is drawn on touch, over the joystick or the vitals').toEqual([]);
    expect(container.textContent, 'the touch render paints something').toBe('');
  });

  it('shows every line when there are fewer than the cap, and nothing at all when none has left', () => {
    const { container } = departed(feed(3));
    expect(renderedLines(container)).toEqual(['event-0', 'event-1', 'event-2']);
    const empty = render(createElement(CombatLog, { notifications: [] }));
    expect(empty.container.textContent, 'an empty feed still paints something').toBe('');
  });

  it('renders NOTHING in capture mode, so the visual baselines cannot see it', () => {
    isCaptureMode.mockReturnValue(true);
    const { container } = departed(feed(50));
    expect(container.textContent, 'the log leaks into the deterministic frames').toBe('');
  });

  it('sits bottom-left and takes no pointer events, on the element it actually renders', () => {
    const { container } = departed(feed(2));
    const root = container.firstElementChild;
    expect(root, 'nothing rendered, so the layout assertion below would be vacuous').toBeTruthy();
    for (const cls of ['absolute', 'left-4', 'pointer-events-none']) {
      expect(root.className, `the log is not ${cls} — it can cover the HUD or swallow clicks`).toContain(cls);
    }
    expect(root.className, 'the log is not anchored to the bottom').toMatch(/\bbottom-/);
  });
});

describe('combat log — nextLog, pure', () => {
  const n = (id) => ({ id, text: `event-${id}` });
  it('adds each notice that left, once, stamped when it left', () => {
    const past = nextLog([], [n(1), n(2)], [n(2)], 1000);
    expect(past).toEqual([{ n: n(1), leftAt: 1000 }]);
    expect(nextLog(past, [n(1), n(2)], [n(2)], 2000), 'a notice already in the log was added again').toEqual(past);
  });
  it('drops an entry LOG_MS after it left, and keeps the newest cap', () => {
    const past = [{ n: n(1), leftAt: 0 }, { n: n(2), leftAt: 10 }];
    expect(nextLog(past, [], [], LOG_MS).map((e) => e.n.id)).toEqual([2]);
    expect(nextLog([], feed(5), [], 0, { cap: 2 }).map((e) => e.n.id)).toEqual([3, 4]);
  });
});

describe('combat log — the HUD wiring', () => {
  it('HUD feeds it the live questSystem notification stream', () => {
    // The one assertion that stays textual: rendering HUD needs the store, a live quest system and a
    // mounted canvas, and the thing under test is a single prop edge. Anchored to the JSX attribute form
    // rather than to a bare token, so a mention in a comment cannot satisfy it.
    const hud = readFileSync(resolve(HERE, '../../src/HUD.jsx'), 'utf8');
    expect(hud).toMatch(/<CombatLog[^>]*notifications=\{questSystem\.notifications\}/);
  });
});
