// @vitest-environment jsdom
// The card of a creature nobody ever had is told once in a life: a monster that comes near puts it by, and does not end it.
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emit, EVENTS } from '../../src/game/eventBus.ts';
import { stance } from '../../src/game/stanceState.ts';
import { resetInput, setActive } from '../../src/input/inputState.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { FriendCard, FriendKeeper } from '../../src/ui/hud/Friend.tsx';

const S = () => useGameStore.getState();
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
afterEach(() => { cleanup(); vi.useRealTimers(); stance.engaged = false; resetInput(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('comes up again after the fight, with its choice, and nobody is swapped unseen meanwhile', () => {
  vi.useFakeTimers();
  useGameStore.setState({ gameStarted: true, atTitle: false, binds: 2, home: [{ type: 'cow' }] });
  setActive(true);
  render(<><FriendKeeper /><FriendCard /></>);
  const up = () => [screen.queryByTestId('friend-card'), screen.queryByTestId('friend-along')].filter(Boolean).length;
  act(() => { emit(EVENTS.friendNews, { type: 'cow', kind: 'joined', home: true, first: true }); });
  pass(600);
  expect(up(), 'SETUP').toBe(2);
  stance.engaged = true;
  pass(400);
  expect(up()).toBe(0);
  fireEvent.keyDown(window, { code: 'KeyU' });
  expect(S().home).toHaveLength(1);
  pass(20_000);
  stance.engaged = false;
  pass(600);
  expect(up()).toBe(2);
  pass(15_000);
  expect(up(), 'and then it goes').toBe(0);
});

it('brings along the one it tells of, where a plain one of its kind came home after it', () => {
  vi.useFakeTimers();
  useGameStore.setState({ gameStarted: true, atTitle: false, binds: 2, home: [{ type: 'cow', starlit: true }, { type: 'cow' }] });
  setActive(true);
  render(<><FriendKeeper /><FriendCard /></>);
  act(() => { emit(EVENTS.friendNews, { type: 'cow', kind: 'joined', home: true, first: true, starlit: true }); });
  pass(600);
  fireEvent.keyDown(window, { code: 'KeyU' });
  expect(S().home).toEqual([{ type: 'cow' }]);
});

it('says what it can still become: with one they have, by itself, or with one they have not met', async () => {
  (await import('../../src/night/nightStrings.ts')).mergeStrings((await import('../../src/i18n/creatureStrings.ts')).CREATURE_STRINGS);
  vi.useFakeTimers();
  setActive(true);
  const may = (type: string, more: Partial<ReturnType<typeof S>>) => {
    useGameStore.setState({ gameStarted: true, atTitle: false, binds: 2, home: [], squad: [], ...more });
    const page = render(<><FriendKeeper /><FriendCard /></>);
    act(() => { emit(EVENTS.friendNews, { type, kind: 'joined', home: false, first: true }); }); pass(600);
    const text = screen.queryByTestId('friend-may')?.textContent ?? null;
    pass(15_000); page.unmount();
    return text;
  };
  expect(may('duskhound', { squad: [{ type: 'duskhound' }, { type: 'skeleton' }] })).toMatch(/become/);
  expect(may('scorchnewt', { squad: [{ type: 'scorchnewt' }] })).toMatch(/10/);
  expect(may('cow', {})).not.toMatch(/victories/);
});
