import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setPadHeld } from '../input/pad.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { tellSilentPad } from './padSilence.ts';

const initial = useGameStore.getInitialState();
const said: string[] = [];
let end = () => {}, state = 'suspended';
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { documentElement: { toggleAttribute() {} } });
  useGameStore.setState({ ...initial, gameStarted: true, addNotification: (m: string) => { said.push(m); } }, true);
  said.length = 0;
  state = 'suspended';
  end = tellSilentPad(() => ({ state }) as AudioContext);
});
afterEach(() => { end(); setPadHeld(null); vi.useRealTimers(); vi.unstubAllGlobals(); useGameStore.setState(initial, true); });

it('whoever plays by a controller in silence is told once how to wake the sound; nobody else is', () => {
  vi.advanceTimersByTime(20_000);
  expect(said, 'told with no controller in hand').toEqual([]);
  setPadHeld('xbox');
  vi.advanceTimersByTime(60_000);
  expect(said).toEqual(['notice.padSilent']);
});

it('a browser that counts the controller\'s button plays on, and nothing is said', () => {
  setPadHeld('xbox');
  state = 'running';
  vi.advanceTimersByTime(20_000);
  expect(said).toEqual([]);
});
