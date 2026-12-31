// @vitest-environment jsdom
// The cards of what was won (src/ui/hud): one at a time in their one place, each for as long as it is meant to be read.
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { emit, EVENTS } from '../../src/game/eventBus.ts';
import { stance } from '../../src/game/stanceState.ts';
import { resetInput, setActive } from '../../src/input/inputState.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { WonderFound, WonderKeeper } from '../../src/ui/hud/WonderFound.tsx';
import { CrateKeeper, CrateWon } from '../../src/ui/hud/CrateWon.tsx';
import { useWonderNews } from '../../src/ui/wonderNews.ts';
import { useCratesWon } from '../../src/store/crateWon.ts';
import { useWonGear } from '../../src/ui/wonGear.ts';
import { CRATE_WEAPONS } from '../../src/game/weapons.ts';
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
afterEach(() => { cleanup(); vi.useRealTimers(); stance.engaged = false; resetInput(); useWonderNews.setState({ waiting: [], up: null }); useCratesWon.setState({ all: [] }); useWonGear.setState({ up: null }); useGameStore.setState(useGameStore.getInitialState(), true); });
const start = () => { vi.useFakeTimers(); useGameStore.setState({ gameStarted: true, atTitle: false }); setActive(true); };
const news = { id: 'broadside', tier: 1, isNew: true, inIt: true, weapon: 'Stone Sword', from: 'pirates' } as const;
const common = CRATE_WEAPONS.find((w) => w.rarity === 'common')!;

it('what the crates held is told first, and the wonder of the chest beside them after it', () => {
  start();
  render(<><WonderKeeper /><CrateKeeper /><WonderFound /><CrateWon /></>);
  act(() => { emit(EVENTS.wonderWon, news); }); pass(400);
  act(() => { emit(EVENTS.crateBroke, { weapon: common, isNew: true, copies: 1, wonder: null }); }); pass(400);
  const up = () => [!!screen.queryByTestId('wonder-found'), !!screen.queryByTestId('crate-card')];
  expect(up()).toEqual([false, true]);
  pass(11400);
  expect(up(), 'for all its seconds').toEqual([true, false]);
  pass(7000);
  expect(up()).toEqual([true, false]);
  pass(2000);
  expect(up()).toEqual([false, false]);
});

it('they wait for a prize that is up already, and its key is not theirs meanwhile', () => {
  start();
  render(<><CrateKeeper /><CrateWon /></>);
  act(() => { useWonGear.setState({ up: 'Everfrost' }); emit(EVENTS.crateBroke, { weapon: common, isNew: true, copies: 1, wonder: null }); }); pass(400);
  expect(screen.queryByTestId('crate-card')).toBeNull();
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyU' })); });
  expect(useCratesWon.getState().all).toHaveLength(1);
  act(() => { useWonGear.setState({ up: null }); }); pass(400);
  expect(screen.getByTestId('crate-card')).toBeTruthy();
});

it('a page opened over a card leaves it its time', () => {
  start();
  const r = render(<><WonderKeeper /><WonderFound /></>);
  act(() => { emit(EVENTS.wonderWon, news); }); pass(1000);
  expect(!!screen.queryByTestId('wonder-found'), 'SETUP').toBe(true);
  r.rerender(<><WonderKeeper /></>); pass(1000);
  r.rerender(<><WonderKeeper /><WonderFound /></>); pass(600);
  expect(!!screen.queryByTestId('wonder-found')).toBe(true);
});

it('a new wonder that had no room in the weapon says so', () => {
  start();
  render(<><CrateKeeper /><CrateWon /></>);
  const S = useGameStore.getState;
  useGameStore.setState({ wonders: { known: { moonfall: 1 }, on: { [common.name]: ['moonfall'] } } });
  let won = S().findWonder('crate', common.name);
  while (won && !won.isNew) won = S().findWonder('crate', common.name);
  expect([won!.isNew, won!.inIt], 'SETUP').toEqual([true, false]);
  act(() => { emit(EVENTS.crateBroke, { weapon: common, isNew: false, copies: 2, wonder: won }); }); pass(400);
  expect(screen.getByTestId('crate-card').textContent).toMatch(/full/);
});
