// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameMethods } from '../../GameMethods.ts';
import { setActive } from '../../input/inputState.ts';
import { build } from '../../powers/build.ts';
import { CAST } from '../../powers/elements.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { PowerPad } from './PowerPad.tsx';

const said: string[] = [], view = { rotation: { x: 0, y: 0 } };
beforeEach(() => {
  vi.useFakeTimers();
  said.length = 0;
  view.rotation.x = view.rotation.y = 0;
  build.open = [...CAST];
  setActive(true);
  useGameStore.setState({ isAlive: true, ember: 100, missionShot: null, gameCamera: view as never });
  GameMethods.powers = { press: (n: number) => { said.push(`+${CAST[n]}`); }, release: (n: number) => { said.push(`-${CAST[n]}`); }, releaseAll() {}, awaken() { said.push('awake'); } } as unknown as typeof GameMethods.powers;
  render(<PowerPad live />);
});
afterEach(() => { cleanup(); delete GameMethods.powers; setActive(false); useGameStore.setState({ missionShot: null, gameCamera: null }); vi.useRealTimers(); });

const pad = () => screen.getByTestId('touch-power'), wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const at = (clientX: number, clientY: number) => ({ pointerId: 1, clientX, clientY });
const tap = () => { fireEvent.pointerDown(pad(), at(100, 100)); fireEvent.pointerUp(pad(), at(100, 100)); };

describe('the power under a thumb', () => {
  it('a flick picks another element, and the next tap throws that one', () => {
    fireEvent.pointerDown(pad(), at(100, 100));
    fireEvent.pointerMove(pad(), at(70, 100));
    fireEvent.pointerUp(pad(), at(70, 100));
    tap();
    expect(said).toEqual(['+frost', '-frost', '+frost', '-frost']);
  });

  it('a slip towards an element that is not there yet leaves the one in hand', () => {
    build.open = ['fire'];
    fireEvent.pointerDown(pad(), at(100, 100));
    expect(screen.getByTestId('pad-petal-frost').dataset.open).toBe('false');
    fireEvent.pointerMove(pad(), at(70, 100));
    fireEvent.pointerUp(pad(), at(70, 100));
    tap();
    expect(said).toEqual(['+fire', '-fire', '+fire', '-fire']);
  });

  it('a thumb that holds on turns the view, and changes no element', () => {
    fireEvent.pointerDown(pad(), at(100, 100));
    wait(300);
    fireEvent.pointerMove(pad(), at(60, 90));
    fireEvent.pointerMove(pad(), at(20, 90));
    expect(said).toEqual(['+fire']);
    expect(view.rotation.y).toBeCloseTo(0.16);
    expect(view.rotation.x).toBeCloseTo(0.02);
    fireEvent.pointerUp(pad(), at(20, 90));
    expect(said).toEqual(['+fire', '-fire']);
  });

  it('is still while a moment is filmed, as every other control is', () => {
    act(() => useGameStore.setState({ missionShot: { at: [0, 0, 0], to: [0, 0, 1], ms: 700 } as never }));
    tap();
    wait(100);
    fireEvent.pointerDown(screen.getByTestId('touch-awaken'));
    expect(said).toEqual([]);
  });
});
