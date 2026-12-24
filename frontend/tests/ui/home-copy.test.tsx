// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../src/ui/panels/panelBundle.ts';
import { whenLoaded } from '../_support/whenLoaded.js';
import { HomeScreenPage } from '../../src/ui/HomeScreenPage.tsx';

const keepAsFile = vi.hoisted(() => vi.fn(() => Promise.resolve(true)));
// Worlds too large to ride in an icon's address, so they are taken by hand.
vi.mock('../../src/game/worldCode.ts', async (real) => ({ ...(await real<object>()), worldsWorthTaking: () => ['w1'], packWorlds: () => Promise.resolve('x'.repeat(700_000)), keepAsFile }));
afterEach(() => { cleanup(); Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); });

it('where the browser refuses the clipboard, the home screen page offers the worlds as a file and says where to bring them in', async () => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('refused')) }, configurable: true });
  render(<HomeScreenPage onClose={() => {}} />);
  fireEvent.click(await whenLoaded(() => screen.queryByTestId('home-copy')));
  fireEvent.click(await whenLoaded(() => screen.queryByTestId('home-file')));
  expect(keepAsFile).toHaveBeenCalledOnce();
  expect(screen.getByTestId('home-screen-panel').textContent).toContain('then "From a file"');
});
