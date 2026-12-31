// @vitest-environment jsdom
// The map of the land as a player works it: when the light of it carries them.
import { afterEach, expect, it } from 'vitest';
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { heldBack } from './places.ts';

afterEach(() => { delete GameMethods.mission; useGameStore.setState(useGameStore.getInitialState(), true); });

it('carries home by day whoever was away when the fire went out, by night only whoever the ending is owed to', () => {
  GameMethods.mission = {} as never;
  const held = (more: object) => { useGameStore.setState({ hearthLit: true, hearthFlame: 0, isAlive: true, coach: null, ...more } as never); return heldBack(useGameStore.getState(), 'home'); };
  expect([held({ isDay: true }), held({ isDay: false }), held({ missions: { giant: { done: true, owed: true } } })]).toEqual([null, 'map.no.out', null]);
});
