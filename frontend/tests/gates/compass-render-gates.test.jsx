// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, act } from '@testing-library/react';
import { Compass } from '../../src/ui/Compass.jsx';
import { COMPASS_PRIORITY, PINNED_KINDS } from '../../src/ui/compassLayout.js';
import { SIEGE_SLOTS, NPC_SLOTS, CHEST_SLOTS } from '../../src/ui/compassMarkers.js';

// A RE-RENDER OF THE COMPASS WRITES NOTHING UNDER ITS STRIP. Its props (the chests, the boss system) change identity
// with every App render, and when the slots were rendered inline each of those re-renders made React 19 re-apply the
// innerHTML of all 15 game-icon slots: tests/e2e/hud-churn.spec.js counted them on CI (run 40946709399: 15 identical
// childList writes on <g>, standing still). The slots are now a memoized child with a stable ref setter.
//
// NOT CHECKED HERE: the ticker's own writes (hud-churn in a browser reads those).
const SLOTS_WITH_ICONS = 20; // every marker but the cardinals has one

describe('the compass strip under a re-render', () => {
  it('re-rendering with new prop objects leaves every slot, icons included, untouched', async () => {
    const props = () => ({ treasureChests: { chests: [], openedChestIds: new Set() }, bossSystem: { bossActive: false } });
    const { container, rerender } = render(<Compass {...props()} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); // the game icons' chunk arrives
    const track = container.querySelector('[data-testid="compass-track"]');
    expect(track.querySelectorAll('[data-compass-label]').length, 'SETUP: the slot pool did not render').toBe(28);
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
    const want = { cardinal: 8, siege: SIEGE_SLOTS, npc: NPC_SLOTS, chest: CHEST_SLOTS };
    for (const kind of COMPASS_PRIORITY) expect(count(kind), `the pool's ${kind} pips`).toBe(want[kind] ?? 1);
    for (const kind of PINNED_KINDS) {
      expect(container.querySelectorAll(`[data-compass-label="${kind}"] [data-compass-chevron]`).length, `${kind}'s chevron cells`).toBe(count(kind));
    }
  });
});
