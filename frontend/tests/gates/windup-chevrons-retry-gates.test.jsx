// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { lazySlot, SLOT_RETRIES } from '../../src/ui/panels/lazyPanels.js';

/**
 * A CHEVRON CHUNK THAT FAILED IS ASKED FOR AGAIN, A BOUNDED NUMBER OF TIMES.
 *
 * The windup chevrons load as their own chunk (HUD.jsx WindupChevronsSlot), as the meadow, the far horizon and the buildings
 * at home do, all through lazySlot (ui/panels/lazyPanels.js). React.lazy keeps a rejection for good, so
 * one failed fetch at boot (an iPad on flaky Wi-Fi) used to drop the chevrons for the session, even after the network
 * came back. This mounts the REAL slot with the chevron module failing its first N loads (vitest runs a mock factory
 * again after it throws, so each load is a real new attempt), and drives time with fake timers.
 *
 * WHAT THIS DOES NOT CHECK: a real network in a browser, and the panels' own retry (tests/gates/lazy-panels-*).
 */
const h = vi.hoisted(() => ({ loads: 0, failFirst: 1 }));
vi.mock('../../src/ui/WindupChevrons', async () => {
  h.loads += 1;
  if (h.loads <= h.failFirst) throw new Error('SIMULATED chevron chunk failure');
  const { createElement } = await import('react');
  return { default: () => createElement('div', { 'data-testid': 'chevrons-loaded' }) };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('the windup chevrons\' chunk after a failed load', () => {
  it('a chunk that keeps failing is asked for SLOT_RETRIES more times, then left alone', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.loads = 0; h.failFirst = Infinity;
    const { WindupChevronsSlot } = await import('../../src/HUD.jsx');
    const { getByTestId } = render(<div data-testid="slot"><WindupChevronsSlot /></div>);
    await settle(0);
    for (let i = 0; i < 20; i++) await settle(60000);
    expect(h.loads, 'a chunk that 404s for good was asked for without bound, or never retried').toBe(1 + SLOT_RETRIES);
    expect(getByTestId('slot').childNodes.length, 'the failed slot rendered something').toBe(0);
    // a remount (the HUD mounted again) asks afresh
    cleanup();
    render(<div data-testid="slot"><WindupChevronsSlot /></div>);
    await settle(0);
    expect(h.loads, 'a remounted slot kept the failed load').toBe(2 + SLOT_RETRIES);
  });

  it('a load that failed once is retried, and the chevrons arrive within a minute without a reload', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.failFirst = h.loads + 1; // the next load fails, the one after succeeds
    const before = h.loads;
    const { WindupChevronsSlot } = await import('../../src/HUD.jsx');
    const { queryByTestId } = render(<div data-testid="slot"><WindupChevronsSlot /></div>);
    await settle(0);
    expect(h.loads - before, 'SETUP: the chunk was never asked for').toBe(1);
    expect(queryByTestId('chevrons-loaded'), 'SETUP: the failing first load rendered the chevrons').toBeNull();
    await settle(60000);
    expect(h.loads - before, 'the failed chunk was never asked for again').toBeGreaterThan(1);
    expect(queryByTestId('chevrons-loaded'), 'the chevrons never arrived after the network came back').not.toBeNull();
  });
});

describe('a piece of the scene whose chunk failed', () => {
  it('its stand-in shows and what is beside it stays mounted, until a later try brings the piece', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let loads = 0, grounds = 0;
    const Models = lazySlot(async () => {
      loads += 1;
      if (loads <= 2) throw new Error('SIMULATED chunk failure');
      return { default: ({ name }) => <i data-testid="models">{name}</i> };
    }, <i data-testid="blocks" />);
    const Ground = () => { React.useEffect(() => { grounds += 1; }, []); return <i data-testid="ground" />; };
    const { queryByTestId } = render(<><Ground /><Models name="forge" /><Models name="cabin" /></>);
    await settle(0);
    expect(document.querySelectorAll('[data-testid=blocks]')).toHaveLength(2);
    for (let i = 0; i < 3; i++) await settle(60000); // a try's failure is drawn, and its wait begun, when act ends
    expect([...document.querySelectorAll('[data-testid=models]')].map((e) => e.textContent)).toEqual(['forge', 'cabin']);
    expect(queryByTestId('blocks')).toBeNull();
    expect(loads, 'two pieces of one chunk each asked for it').toBe(3);
    expect(grounds, 'the ground beside it was built again').toBe(1);
  });
});
