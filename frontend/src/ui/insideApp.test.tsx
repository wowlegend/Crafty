// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MENU_STRINGS } from '../i18n/menuStrings.ts';
import { mergeStrings } from '../night/nightStrings.js';
import { InsideAppOffer } from './InsideAppOffer.tsx';

mergeStrings(MENU_STRINGS);
afterEach(cleanup);
it('who plays inside another app is shown the way to their own browser, once a visit', () => {
  const open = vi.spyOn(window, 'open').mockImplementation(() => window);
  render(<InsideAppOffer inside="ios" />);
  fireEvent.click(screen.getByTestId('inside-app-go'));
  expect(open.mock.calls[0][0]).toBe(`x-safari-${location.origin}/`);
  expect(screen.getByTestId('inside-app').textContent).toMatch(/Safari/);
  fireEvent.click(screen.getByTestId('inside-app-no'));
  expect(screen.queryByTestId('inside-app')).toBe(null);
});
