// @vitest-environment jsdom
// What changes many times a second redraws the piece that shows it and nothing else: the whole screen was once drawn again from its root every second,
// for as long as the mana was coming back.
import { afterEach, expect, it, vi } from 'vitest';
import { Profiler } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { useVitality } from '../../src/systems/useVitality.ts';
import { Vitals } from '../../src/ui/hud/Vitals.tsx';

const S = () => useGameStore.getState();
afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('a second\'s mana, a blow at the dragon and a kill\'s XP redraw the bars alone', () => {
  vi.useFakeTimers();
  useGameStore.setState({ mana: 0, maxMana: 100, isAlive: true, bossActive: true, bossHealth: 500 });
  const drawn = [];
  const Root = () => { useVitality(); drawn.push('root'); return <Profiler id="bars" onRender={() => drawn.push('bars')}><Vitals /></Profiler>; };
  render(<Root />);
  drawn.length = 0;
  act(() => { vi.advanceTimersByTime(1000); });
  expect(S().mana).toBe(10);
  act(() => { useGameStore.setState({ bossHealth: 480 }); });
  act(() => { S().grantXP(5, 'kill'); });
  expect([...new Set(drawn)]).toEqual(['bars']);
});

it('what the frame tells the screen six times a second is news only when it changed', () => {
  const wolf = { id: 3, type: 'wolf', health: 20, maxHealth: 20, isAlly: false, elite: null };
  S().setTargetEntity(wolf);
  S().setAbilityCooldowns({ snare: null });
  let told = 0;
  const stop = useGameStore.subscribe(() => { told += 1; });
  S().setTargetEntity({ ...wolf });
  S().setAbilityCooldowns({ snare: null });
  expect(told).toBe(0);
  S().setTargetEntity({ ...wolf, health: 12 });
  S().setTargetEntity(null);
  stop();
  expect([told, S().targetEntity]).toEqual([2, null]);
});
