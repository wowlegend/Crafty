// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { JoinScreen } from './JoinScreen.tsx';
import { CoopPanel } from './CoopPanel.tsx';
import { joinOpenWorld, joinWorld } from '../session.ts';

vi.mock('../../ui/title/TitleBackdrop.tsx', () => ({ TitleBackdrop: () => null }));
beforeEach(() => { vi.stubGlobal('fetch', async () => new Response('{"error":"gone"}', { status: 404 })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([['a friend\'s', false, () => joinWorld('not a code')], ['the open', true, () => joinOpenWorld()]])('one who could not get into %s world and plays their own finds nothing of it on their page of friends', async (_, open, visit) => {
  const page = render(<JoinScreen open={open} onJoin={() => {}} onHome={() => page.unmount()} />);
  await act(visit);
  expect(screen.getByRole('alert'), 'SETUP: they are told why').toBeTruthy();
  fireEvent.click(screen.getByTestId('join-home'));
  render(<CoopPanel onClose={() => {}} />); // the same page goes on (startGame.tsx own)
  expect(screen.queryByRole('alert')).toBe(null);
  expect(document.body.textContent).toContain('Up to three friends can join this world');
});
