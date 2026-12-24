// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary.tsx';

const Boom = (): never => { throw new Error('the sky fell'); };
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('stands in for the game once it has crashed, with what went wrong, and says so on the console for the play specs', () => {
  render(<ErrorBoundary><p>the game</p></ErrorBoundary>);
  expect([screen.queryByText('the game') !== null, screen.queryByTestId('error-boundary')]).toEqual([true, null]);
  cleanup();
  render(<ErrorBoundary><Boom /></ErrorBoundary>);
  const { style, textContent } = screen.getByTestId('error-boundary');
  expect(textContent).toContain('the sky fell');
  expect(style.background, 'a crash can come before any stylesheet').not.toBe('');
  expect(vi.mocked(console.error).mock.calls.some(([said]) => String(said).includes('ErrorBoundary caught an error'))).toBe(true);
});

it('its button loads the page anew', () => {
  const reload = vi.fn(), { location } = window;
  Reflect.deleteProperty(window, 'location');
  Object.assign(window, { location: { ...location, reload } });
  try {
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    fireEvent.click(screen.getByTestId('error-reload'));
    expect(reload).toHaveBeenCalledOnce();
  } finally { Object.assign(window, { location }); }
});
