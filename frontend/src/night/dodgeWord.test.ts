// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EVENTS, emit } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { DODGE_WORD, watchDodge } from './dodgeWord.ts';

let now = 0, stop = () => {};
vi.mock('../game/worldClock.ts', async (real) => ({ ...await real<object>(), worldNow: () => now }));
vi.mock('../game/whoStruck.ts', () => ({ whoStruck: (key: string) => (key.startsWith('mob:') ? {} : null) }));
const said = vi.fn();
const blow = (key = 'mob:7') => emit(EVENTS.playerHurt, key, 5);
beforeEach(() => { now = 1000; localStorage.clear(); said.mockClear(); useGameStore.setState({ addNotification: said, isAlive: true, beastFormActive: false }); stop = watchDodge(); });
afterEach(() => stop());

it('tells whoever is struck again and again and never rolls, and only a monster’s blows count', () => {
  for (let i = 0; i < 5; i++) blow('fall');
  blow(); blow();
  expect(said).not.toHaveBeenCalled();
  blow(); blow();
  expect(said).toHaveBeenCalledTimes(1);
  now += DODGE_WORD.restMs + 1;
  blow();
  expect(said).toHaveBeenCalledTimes(2);
});

it('is never said again once they have rolled, in this world or the next', () => {
  emit(EVENTS.verbUsed, 'dodge');
  for (let i = 0; i < 5; i++) blow();
  stop = watchDodge();
  for (let i = 0; i < 5; i++) blow();
  expect(said).not.toHaveBeenCalled();
});
