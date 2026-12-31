// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
it('where the app gives no clipboard the link stands there, marked, to be copied by hand', async () => {
  render(<InsideAppOffer inside="android" />);
  await act(async () => { fireEvent.click(screen.getByTestId('inside-app-copy')); });
  const link = screen.getByTestId<HTMLInputElement>('inside-app-link');
  expect([link.value, link.selectionEnd! - link.selectionStart!]).toEqual([`${location.origin}/`, location.origin.length + 1]);
});
