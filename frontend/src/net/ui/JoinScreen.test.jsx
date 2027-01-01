// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { JoinScreen } from './JoinScreen.tsx';
import { CoopPanel } from './CoopPanel.tsx';
import { joinOpenWorld, joinWorld } from '../session.ts';
import { HEROES, useOwnHero } from '../../game/heroes.ts';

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
  expect(document.body.textContent).toContain('Up to four friends can join this world');
});

it('somebody new knocks as another hero than most hosts are, or as the one they press; who plays their own world instead was never asked', () => {
  const shown = () => HEROES.findIndex(({ id }) => screen.getByTestId(`join-hero-${id}`).getAttribute('aria-pressed') === 'true'), is = () => [useOwnHero.getState().hero, localStorage.getItem('crafty.hero')];
  const opens = () => { cleanup(); localStorage.clear(); useOwnHero.setState({ hero: 0 }); render(<JoinScreen open={false} fresh onJoin={() => {}} onHome={() => {}} />); return shown(); };
  expect(opens()).toBeGreaterThan(0);
  fireEvent.click(screen.getByTestId('join-home'));
  expect(is()).toEqual([0, null]);
  const other = opens();
  fireEvent.click(screen.getByTestId('join-knock'));
  expect(is()).toEqual([other, `${other}`]);
  opens();
  fireEvent.click(screen.getByTestId('join-hero-warden'));
  expect(shown()).toBe(0);
  fireEvent.click(screen.getByTestId('join-knock'));
  expect(is()).toEqual([0, '0']);
});
