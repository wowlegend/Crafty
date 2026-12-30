// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { SettingsPanel } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// The frame rate's setting, by the button a player has.
beforeEach(() => {
  useGameStore.setState({ frameCap: 60 });
});
afterEach(cleanup);

const toggle = () => screen.getByTestId('frame-cap-toggle');

describe('Settings — Frame Rate', () => {
  it('is off when capped at 60, and a click takes the cap off and puts it back', () => {
    render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} />);
    expect(toggle().getAttribute('aria-checked'), 'the capped state reads as smooth').toBe('false');

    fireEvent.click(toggle());
    expect(useGameStore.getState().frameCap, 'the click did not change the cap').toBe(0);
    expect(toggle().getAttribute('aria-checked'), 'the switch does not say it is on').toBe('true');

    fireEvent.click(toggle());
    expect(useGameStore.getState().frameCap, 'a second click did not restore the cap').toBe(60);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('names what the choice does for a screen reader', () => {
    render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} />);
    expect(toggle().getAttribute('aria-label'), 'the toggle has no accessible name').toMatch(/Frame rate/i);
  });
});

// Up and down are turned round for the hands the player has: a laptop is asked of its mouse and a controller, never of a finger.
describe('Settings: up and down turned round', () => {
  beforeEach(() => { Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true }); vi.stubGlobal('PointerEvent', class extends Event {}); });
  afterEach(() => { delete navigator.maxTouchPoints; vi.unstubAllGlobals(); });
  it('has a switch for each of these hands, and each turns its own', () => {
    render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} />);
    expect(screen.queryByTestId('invert-touch')).toBeNull();
    const now = () => { const s = useGameStore.getState(); return [s.invertMouse, s.invertPad, s.invertTouch]; };
    fireEvent.click(screen.getByTestId('invert-pad'));
    expect(now()).toEqual([false, true, false]);
    fireEvent.click(screen.getByRole('switch', { name: /up and down.*mouse/i }));
    expect(now()).toEqual([true, true, false]);
    fireEvent.click(screen.getByTestId('invert-pad'));
    expect(now()).toEqual([true, false, false]);
    useGameStore.setState({ invertMouse: false });
  });
});

// A night siege is survived, never skipped: no control in the pause menu may turn night into day.
//
// Every control is driven and the clock is read after each one, so the failure names the control. The panel is
// rendered with every optional row it has. Buttons are re-queried after each click, so a row a click mounts is clicked
// too. Every slider is driven to its min and its max. This drives only buttons, switches and range sliders, so the census
// fails on any other control a player can reach: by native element, by ARIA widget role, or by a tab stop on anything
// else. It runs on mount and after every click. An element with only a click handler (no role, no tab stop) is invisible
// to it, as it is to a keyboard.
describe('Settings — no control moves the clock', () => {
  const NIGHT = { isDay: false, gameTime: 0.75 };
  const UNDRIVEN = [
    'input:not([type="range"])', 'select', 'textarea', 'a[href]', '[contenteditable]:not([contenteditable="false"])',
    '[role="checkbox"]', '[role="combobox"]', '[role="radio"]', '[role="tab"]', '[role^="menuitem"]',
    '[role="option"]', '[role="spinbutton"]', '[role="link"]', '[role="slider"]:not(input[type="range"])',
    '[tabindex]:not([tabindex^="-"]):not(button):not([role="button"]):not(input[type="range"])',
  ].join(', ');

  it('every button and every slider leaves night as night and the clock where it was', () => {
    useGameStore.setState({ ...NIGHT, frameCap: 60, masterMuted: false, lookSensitivity: 1 });
    render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}}
      onOpenWorldManager={() => {}} onOpenCredits={() => {}} />);
    const held = (what) => {
      const s = useGameStore.getState();
      expect(s.isDay, `${what} turned night into day`).toBe(false);
      expect(s.gameTime, `${what} moved the clock`).toBe(0.75);
    };

    const census = (when) => {
      const others = [...document.body.querySelectorAll(UNDRIVEN)].map((e) => e.outerHTML.slice(0, 120));
      expect(others, `${when}, the panel has a control this gate does not drive`).toEqual([]);
    };
    census('on mount');

    const clicked = new Set();
    for (let next; (next = [...screen.queryAllByRole('button'), ...screen.queryAllByRole('switch')].find((b) => !clicked.has(b)));) {
      clicked.add(next);
      expect(clicked.size, 'a click keeps minting new buttons').toBeLessThan(60);
      const name = next.getAttribute('aria-label') || next.textContent.trim();
      fireEvent.click(next);
      held(`the "${name}" button`);
      census(`after the "${name}" click`);
    }
    expect(clicked.size, 'the panel rendered too few buttons for this to have clicked anything').toBeGreaterThanOrEqual(9);

    const sliders = screen.getAllByRole('slider');
    expect(sliders.length, 'the panel rendered too few sliders for this to have driven anything').toBeGreaterThanOrEqual(4);
    for (const s of sliders) {
      for (const v of [s.min, s.max]) {
        fireEvent.change(s, { target: { value: v } });
        held(`the "${s.getAttribute('aria-label')}" slider at ${v}`);
      }
    }

    // Presence, same instruments: a click and a slider move both reach the store.
    const s = useGameStore.getState();
    expect(s.frameCap, 'the Frame Rate click never landed').toBe(0);
    expect(s.masterMuted, 'the Mute All click never landed').toBe(true);
    expect(s.lookSensitivity, 'the Look Sensitivity slider never reached the store').toBe(2.5);
  });
});
