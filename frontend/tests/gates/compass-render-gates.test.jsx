// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { Compass } from '../../src/ui/Compass.jsx';
import { COMPASS_PRIORITY, PINNED_KINDS } from '../../src/ui/compassLayout.js';
import { SIEGE_SLOTS, CHEST_SLOTS, MATE_SLOTS } from '../../src/ui/compassMarkers.js';
import * as layout from '../../src/ui/compassLayout.js';
import { Matrix4 } from 'three';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { GameMethods } from '../../src/GameMethods';
import { CARDINALS } from '../../src/ui/compassMarkers.ts';
import { whenLoaded } from '../_support/whenLoaded.js';

// A RE-RENDER OF THE COMPASS WRITES NOTHING UNDER ITS STRIP. Its props (the chests, the boss system) change identity
// with every App render, and when the slots were rendered inline each of those re-renders made React 19 re-apply the
// innerHTML of all its game-icon slots: tests/e2e/hud-churn.spec.js counted them on CI (run 40946709399: 15 identical
// childList writes on <g>, standing still). The slots are now a memoized child with a stable ref setter.
//
// NOT CHECKED HERE: the ticker's own writes (hud-churn in a browser reads those).
const BELL = { x: -60, z: -500 };
const SLOTS_WITH_ICONS = 20; // every marker but the cardinals and the friends, who are gems

describe('the compass strip under a re-render', () => {
  it('re-rendering with new prop objects leaves every slot, icons included, untouched', async () => {
    const props = () => ({ treasureChests: { chests: [], openedChestIds: new Set() }, bossSystem: { bossActive: false } });
    const { container, rerender } = render(<Compass {...props()} />);
    const track = container.querySelector('[data-testid="hud-compass"]');
    await whenLoaded(() => track.querySelector('[data-compass-label] svg:has(path)')); // the game icons' chunk
    expect(track.querySelectorAll('[data-compass-label]').length, 'SETUP: the slot pool did not render').toBe(SLOTS_WITH_ICONS + CARDINALS.length + MATE_SLOTS);
    expect(track.querySelectorAll('[data-compass-label] svg:has(path)').length, 'SETUP: the game icons were never drawn').toBe(SLOTS_WITH_ICONS);
    const records = [];
    const mo = new MutationObserver((rs) => records.push(...rs));
    mo.observe(track, { childList: true, subtree: true, attributes: true, characterData: true });
    for (let i = 0; i < 3; i++) rerender(<Compass {...props()} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    mo.disconnect();
    expect(records.map((r) => `${r.type} ${r.target.nodeName}`), 'a re-render wrote under the strip').toEqual([]);
  });

  // A marker with no slot is laid out and never drawn: nothing fails but the strip, so only an e2e would see it. Every
  // kind the layout ranks has its pips in the pool, as many as the marker builder can emit, and a pinned kind has its
  // chevron cell.
  it('every kind the layout ranks has a slot for each marker it can show, and each pinned kind a chevron', () => {
    const { container } = render(<Compass treasureChests={{ chests: [], openedChestIds: new Set() }} bossSystem={{ bossActive: false }} />);
    const count = (kind) => container.querySelectorAll(`[data-compass-pip="${kind}"]`).length;
    const want = { cardinal: 8, siege: SIEGE_SLOTS, chest: CHEST_SLOTS, mate: MATE_SLOTS };
    for (const kind of COMPASS_PRIORITY) expect(count(kind), `the pool's ${kind} pips`).toBe(want[kind] ?? 1);
    for (const kind of PINNED_KINDS) {
      expect(container.querySelectorAll(`[data-compass-label="${kind}"] [data-compass-chevron]`).length, `${kind}'s chevron cells`).toBe(count(kind));
    }
  });

  // The strip is worked out for every frame the game draws: 7 KB of garbage each, and a label's width read back makes the
  // browser lay the page out in the middle of the frame.
  it('costs nothing while the player stands, and no measuring as the metres count down', () => {
    cleanup(); // the strips above still tick on the page's own clock
    let now = 1000;
    const frames = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (fn) => frames.push(fn));
    const frame = (n = 1) => { for (; n > 0; n--) { now += 16; for (const fn of frames.splice(0)) fn(now); } };
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
    const widths = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40);
    const laid = vi.spyOn(layout, 'layoutCompass');
    useGameStore.setState({ gameCamera: { matrixWorld: new Matrix4() }, playerPosition: { x: 60, y: 30, z: 0 }, questSpine: { index: 3 }, missionHere: null });
    GameMethods.mission = { road: () => ({ at: BELL }), mark: () => BELL, caves: { mouth: () => null }, secrets: { stars: { lying: () => null } } };
    const { container, unmount } = render(<Compass />);
    try {
      const words = () => [...container.querySelectorAll('[data-followed="true"]')].map((n) => n.textContent).join();
      frame(2);
      expect(words(), 'SETUP: a place is followed, with its distance').toMatch(/\d/);
      laid.mockClear();
      frame(60);
      expect(laid.mock.calls.length, 'laid out a second time each frame, standing still').toBeLessThanOrEqual(8);
      const before = words();
      widths.mockClear();
      for (let i = 0; i < 20; i++) { useGameStore.setState({ playerPosition: { x: 60 - i / 2, y: 30, z: i / 4 } }); frame(); }
      expect(words()).not.toBe(before);
      expect(laid.mock.calls.length, 'SETUP: walking moves the strip').toBeGreaterThan(20);
      expect(widths.mock.calls.length, 'the page laid out again for a number as wide as the last').toBe(0);
      // Held at the edge, a place just off the strip and one at their back looked the same, and a new player walked away from their first chest.
      const from = (x, z) => { useGameStore.setState({ playerPosition: { x, y: 30, z } }); frame(); return words(); };
      expect(from(BELL.x + 40, BELL.z - 5)).not.toMatch(/Behind you/); // a little behind their left shoulder
      expect(from(BELL.x + 40, BELL.z - 60)).toMatch(/^\u2039 Behind you/);
      expect(from(BELL.x + 40, BELL.z - 20), 'once said it stays through a small turn').toMatch(/Behind you/);
      expect(from(BELL.x + 40, BELL.z - 5)).not.toMatch(/Behind you/);
      expect(from(BELL.x, BELL.z + 60)).toMatch(/^\d/);
    } finally { unmount(); delete GameMethods.mission; vi.unstubAllGlobals(); vi.restoreAllMocks(); }
  });
});
