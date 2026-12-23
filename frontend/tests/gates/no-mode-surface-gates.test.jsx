// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { SettingsPanel } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// THE MODE SURFACE IS GONE (DECISIONS 2026-10-28 W1-H item 4). Every game is costed, so the Settings panel's
// creative/survival toggle went with the store's gameMode.
//
// The Settings case reads CONTROLS, not label text: a toggle with its strings removed renders a key or nothing, and
// reads clean. So the store is planted with a live mode and a spy setter, as a control reading them would find it, and
// every button in the panel is clicked; none may call the setter, and none may name a mode.
//
// WHAT THIS DOES NOT CHECK: any other panel, or the running game (tests/e2e/the-cut.spec.js).
//
// Mutation-Proof: see the commit trailers (the toggle row put back into GamePanels.jsx
// with and without its strings).
beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
});
afterEach(() => {
  cleanup();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

const MODE_TEXT = /\bMode\b|creative|survival/i;

describe('no game mode on any surface', () => {
  it('no Settings control writes or names a game mode, with a live mode planted in the store', () => {
    const setGameMode = vi.fn();
    useGameStore.setState({ gameMode: 'creative', setGameMode, frameCap: 60 });
    render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} onOpenWorldManager={() => {}} onOpenCredits={() => {}} />);
    expect(screen.getByTestId('frame-cap-toggle'), 'SETUP: the Settings panel did not render its rows').toBeTruthy();
    expect(screen.getByRole('dialog').textContent, 'the Settings panel offers a game mode').not.toMatch(/Game Mode|panel\.gameMode|creative|survival/i);

    const clicked = new Set();
    const named = [];
    for (let next; (next = [...screen.queryAllByRole('button'), ...screen.queryAllByRole('switch')].find((b) => !clicked.has(b)));) {
      clicked.add(next);
      expect(clicked.size, 'a click keeps minting new buttons').toBeLessThan(60);
      const name = next.getAttribute('aria-label') || next.textContent.trim();
      named.push(name);
      expect(name, 'a Settings button names a game mode').not.toMatch(MODE_TEXT);
      fireEvent.click(next);
      expect(setGameMode, `the "${name}" button wrote a game mode`).not.toHaveBeenCalled();
    }
    expect(clicked.size, `the panel rendered too few buttons for this to have clicked anything: ${JSON.stringify(named)}`).toBeGreaterThanOrEqual(9);
    // Presence, same instrument: a click on a real row reaches the store.
    expect(useGameStore.getState().frameCap, 'SETUP: the Frame Rate click never landed').toBe(0);
    expect(useGameStore.getState().gameMode, 'a Settings click moved the planted mode').toBe('creative');
  });
});
