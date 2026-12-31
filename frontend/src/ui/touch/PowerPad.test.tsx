// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameMethods } from '../../GameMethods.ts';
import { setActive } from '../../input/inputState.ts';
import { worldNow } from '../../game/worldClock.ts';
import { awake } from '../../powers/build.ts';
import { CAST, SPELL, type Cast } from '../../powers/elements.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { turn } from '../../../tests/_support/turn.ts';
import { FANS } from './fightPad.ts';
import { LINGER_MS, PowerPad } from './PowerPad.tsx';

const said: string[] = [], view = { rotation: { x: 0, y: 0 } };
const know = (...open: Cast[]) => useGameStore.setState((s) => ({ runeBook: { ...s.runeBook, open } }));
beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
  view.rotation.x = view.rotation.y = 0;
  know(...CAST);
  setActive(true);
  useGameStore.setState({ isAlive: true, ember: 100, mana: 100, missionShot: null, gameCamera: view as never, activeSpell: SPELL.fire });
  GameMethods.powers = {
    press: (n: number) => { said.push(`+${CAST[n]}`); useGameStore.setState({ activeSpell: SPELL[CAST[n]] }); }, release: (n: number) => { said.push(`-${CAST[n]}`); },
    releaseAll() { said.push('off'); }, awaken() { said.push('awake'); },
  } as unknown as typeof GameMethods.powers;
  render(<PowerPad live />);
});
afterEach(() => { cleanup(); delete GameMethods.powers; setActive(false); useGameStore.setState({ missionShot: null, gameCamera: null }); vi.useRealTimers(); });

const pad = () => screen.getByTestId('touch-power'), petal = (e: Cast) => screen.getByTestId(`pad-petal-${e}`), wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** Whether the elements are there to be seen and touched. */
const up = () => !!screen.queryByTestId('pad-fan')?.dataset.up;
const FROM = { x: 700, y: 300 }, at = (x: number, y: number, pointerId = 1) => ({ pointerId, clientX: FROM.x + x, clientY: FROM.y + y });
const down = () => fireEvent.pointerDown(pad(), at(0, 0)), lift = (x = 0, y = 0) => fireEvent.pointerUp(pad(), at(x, y)), slide = (x: number, y: number) => fireEvent.pointerMove(pad(), at(x, y));
const tap = () => { down(); lift(); };
/** Where an element stands from the button, as the screen counts. */
const way = (e: Cast) => [FANS.under[e][0], -FANS.under[e][1]] as const;

describe('the choice of an element under a thumb', () => {
  it('is dark where the mana is short for it', () => {
    act(() => useGameStore.setState({ mana: 11 }));
    expect(CAST.map((e) => petal(e).dataset.dry)).toEqual([undefined, undefined, 'true', 'true']);
    expect(screen.getByTestId('pad-power').dataset.dry).toBeUndefined();
    act(() => useGameStore.setState({ mana: 5 }));
    expect(screen.getByTestId('pad-power').dataset.dry).toBe('true');
    // Blood Price asks for life, and no mana.
    const { runeBook } = useGameStore.getState();
    act(() => useGameStore.setState({ playerHealth: 100, maxHealth: 100, runeBook: { ...runeBook, curses: ['blood'] } }));
    expect(screen.getByTestId('pad-power').dataset.dry).toBeUndefined();
    act(() => useGameStore.setState({ playerHealth: 2 }));
    expect(screen.getByTestId('pad-power').dataset.dry).toBe('true');
    act(() => useGameStore.setState({ playerHealth: 100, runeBook }));
    Object.assign(awake, { heart: 'blade', until: worldNow() + 15000 }); // an awakened Heart casts for nothing
    act(() => useGameStore.setState({ mana: 4 }));
    expect([screen.getByTestId('pad-power'), petal('void')].map((el) => el.dataset.dry)).toEqual([undefined, undefined]);
    awake.heart = null;
  });

  it('stays for as long as the thumb is down', () => {
    down();
    wait(20000);
    expect(up()).toBe(true);
    expect(CAST.map((e) => petal(e).dataset.lit)).toEqual(['true', 'false', 'false', 'false']);
  });

  it('stays after a tap for three seconds and more, and then goes by itself', () => {
    tap();
    wait(3000);
    expect(up()).toBe(true);
    wait(LINGER_MS);
    expect(up()).toBe(false);
  });

  it('a tap on one throws it, puts it in hand and closes the choice at once', () => {
    tap();
    wait(1500);
    fireEvent.pointerDown(petal('storm'), at(0, 0));
    expect(said).toEqual(['+fire', '-fire', '+storm']);
    expect(up()).toBe(false);
    fireEvent.pointerUp(petal('storm'), at(0, 0));
    expect(screen.getByTestId('pad-power').dataset.element).toBe('storm');
    tap();
    expect(said.slice(2)).toEqual(['+storm', '-storm', '+storm', '-storm']);
  });

  it('a thumb that has rested as long as it likes slides onto one, and what the last was gathering is not thrown', () => {
    down();
    wait(4000);
    const [x, y] = way('void');
    slide(x / 2, y / 2);
    slide(x, y);
    expect(petal('void').dataset.over).toBe('true');
    expect(up()).toBe(true);
    wait(200);
    expect(said).toEqual(['+fire', 'off', '+void']);
    expect(up()).toBe(false);
    lift(x, y);
    expect(said.at(-1)).toBe('-void');
    expect(view.rotation).toEqual({ x: 0, y: 0 });
  });

  it('a quick slide throws the one it lifts from, and nothing before it', () => {
    down();
    const [x, y] = way('frost');
    slide(x / 2, y / 2);
    wait(100);
    slide(x, y);
    lift(x, y);
    expect(said).toEqual(['+frost', '-frost']);
  });

  it('goes at once with a touch on anything else at that hand, and not with the thumb that walks', () => {
    tap();
    fireEvent.pointerDown(document.body, { pointerId: 7, clientX: 60, clientY: 300 });
    expect(up()).toBe(true);
    fireEvent.pointerDown(document.body, { pointerId: 8, clientX: window.innerWidth - 40, clientY: 200 });
    expect(up()).toBe(false);
  });

  it('is not there while there is only one', () => {
    act(() => know('fire'));
    tap();
    expect(screen.queryByTestId('pad-fan')).toBeNull();
    expect(said).toEqual(['+fire', '-fire']);
  });
});

describe('the power under a thumb', () => {
  it('a thumb that goes anywhere else turns the view, and changes no element', () => {
    down();
    wait(300);
    slide(-20, -5);
    slide(-60, -5);
    slide(...way('fire'));
    wait(1000);
    expect(said).toEqual(['+fire']);
    expect(view.rotation.y).toBeGreaterThan(0.15);
    lift(-60, -5);
    expect(said).toEqual(['+fire', '-fire']);
  });

  it('what it holds is called off as the phone is turned, and it hears the next thumb', () => {
    down();
    wait(200);
    act(turn); // and the lift is never told
    fireEvent.pointerDown(pad(), at(0, 0, 2));
    fireEvent.pointerUp(pad(), at(0, 0, 2));
    expect(said).toEqual(['+fire', 'off', '+fire', '-fire']);
  });

  it('is still while a moment is filmed, as every other control is', () => {
    act(() => useGameStore.setState({ missionShot: { at: [0, 0, 0], to: [0, 0, 1], ms: 700 } as never }));
    tap();
    wait(100);
    fireEvent.pointerDown(screen.getByTestId('touch-awaken'));
    expect(said).toEqual([]);
  });
});

it('the full fire has its button only while it is full', () => {
  fireEvent.pointerDown(screen.getByTestId('touch-awaken'));
  expect(said).toEqual(['awake']);
  act(() => { useGameStore.setState({ ember: 99 }); });
  expect(screen.queryByTestId('touch-awaken')).toBeNull();
});
