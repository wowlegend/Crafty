// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ErrorBoundary } from '../../src/ui/ErrorBoundary.jsx';

// The crash screen, rendered by crashing something.
const Boom = () => { throw new Error('the sky fell'); };
const Fine = () => createElement('div', null, 'the game');

let consoleError;
beforeEach(() => { consoleError = vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); consoleError.mockRestore(); });

describe('the crash screen appears when something crashes', () => {
  it('passes children through untouched when nothing throws', () => {
    // The presence case first. Without it, a boundary that rendered the fallback unconditionally — or one
    // that rendered nothing ever — would satisfy every assertion below.
    render(createElement(ErrorBoundary, null, createElement(Fine)));
    expect(screen.getByText('the game')).toBeTruthy();
    expect(screen.queryByTestId('error-boundary'), 'the fallback shows when nothing has gone wrong').toBeNull();
  });

  it('catches a throwing child and shows the fallback instead of a white screen', () => {
    render(createElement(ErrorBoundary, null, createElement(Boom)));
    expect(screen.getByTestId('error-boundary'), 'the app unmounted to nothing — the player sees a blank page').toBeTruthy();
  });

  it('shows the player what went wrong, in text they can read back', () => {
    render(createElement(ErrorBoundary, null, createElement(Boom)));
    expect(screen.getByTestId('error-boundary').textContent).toContain('the sky fell');
  });

  it('the Reload button is WIRED, not merely present', () => {
    // `window.location.reload` appearing in the source proves nothing about the button. Clicking it does.
    const reload = vi.fn();
    const original = window.location;
    delete window.location;
    window.location = { ...original, reload };
    try {
      render(createElement(ErrorBoundary, null, createElement(Boom)));
      fireEvent.click(screen.getByTestId('error-reload'));
      expect(reload, 'the only way out of the crash screen does nothing').toHaveBeenCalledTimes(1);
    } finally { window.location = original; }
  });

  it('paints its own background and border rather than inheriting a stylesheet that may not have loaded', () => {
    // Read off the RENDERED element, not the source. The point is not the specific hex — it is that the
    // crash screen carries its own paint, because a crash can predate applyThemeVars and the CSS.
    render(createElement(ErrorBoundary, null, createElement(Boom)));
    const root = screen.getByTestId('error-boundary');
    expect(root.style.background, 'the crash screen has no background of its own').not.toBe('');
    const panel = root.firstElementChild;
    expect(panel.style.border, 'the panel has no self-contained border').toMatch(/solid/);
  });
});

describe('the component stack is for developers, not players', () => {
  it.each([[true, 'shown to'], [false, 'kept from']])('with DEV %s it is %s whoever is looking', (dev) => {
    vi.stubEnv('DEV', dev);
    render(createElement(ErrorBoundary, null, createElement(Boom)));
    vi.unstubAllEnvs();
    expect(screen.queryByTestId('error-stack')?.textContent.includes('Boom') ?? false).toBe(dev);
  });

  it('logs the crash so it reaches the console capture the E2E reads', () => {
    render(createElement(ErrorBoundary, null, createElement(Boom)));
    const logged = consoleError.mock.calls.some((args) => String(args[0]).includes('ErrorBoundary caught an error'));
    expect(logged, 'a crash leaves no trace in the console — the probes cannot see it').toBe(true);
  });
});
