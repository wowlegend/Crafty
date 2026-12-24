// @vitest-environment jsdom
// The bars say what the store holds, by the names the store holds it under: a name nobody writes once showed 0 at full health. And a second's
// mana redraws the bars and nothing else: it used to redraw the whole screen from its root, once a second, for as long as the mana was coming back.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { Profiler } from 'react';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { selectHudState } from '../../src/store/hudState.js';
import { useVitality } from '../../src/systems/useVitality.js';
import { Vitals } from '../../src/ui/hud/Vitals.jsx';

afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('the bars', () => {
  it('show the health and the mana the player has', () => {
    useGameStore.setState({ playerHealth: 73, maxHealth: 100, mana: 20, maxMana: 100 });
    render(<Vitals />);
    expect([screen.getByTestId('stat-health').textContent, screen.getByTestId('stat-mana').textContent]).toEqual(['73', '20']);
    act(() => { useGameStore.setState({ playerHealth: 60 }); });
    expect(screen.getByTestId('stat-health').textContent).toBe('60');
  });

  it('are all that is redrawn when a second\'s mana comes back, the dragon is hit or a kill gives its XP', () => {
    vi.useFakeTimers();
    useGameStore.setState({ mana: 0, maxMana: 100, isAlive: true, bossActive: true, bossHealth: 500 });
    const drawn = [];
    const Root = () => { useVitality(); useGameStore(useShallow(selectHudState)); drawn.push('root'); return <Profiler id="bars" onRender={() => drawn.push('bars')}><Vitals /></Profiler>; };
    render(<Root />);
    drawn.length = 0;
    act(() => { vi.advanceTimersByTime(1000); });
    expect(useGameStore.getState().mana).toBe(10);
    act(() => { useGameStore.setState({ bossHealth: 480 }); });
    act(() => { useGameStore.getState().grantXP(5, 'kill'); });
    expect([...new Set(drawn)]).toEqual(['bars']);
  });
});

describe('what the frame tells the screen six times a second', () => {
  it('is news only when it changed', () => {
    const wolf = { id: 3, type: 'wolf', health: 20, maxHealth: 20, isAlly: false, elite: null };
    const s = useGameStore.getState();
    s.setTargetEntity(wolf);
    s.setAbilityCooldowns({ snare: null });
    let told = 0;
    const stop = useGameStore.subscribe(() => { told += 1; });
    s.setTargetEntity({ ...wolf });
    s.setAbilityCooldowns({ snare: null });
    expect(told).toBe(0);
    s.setTargetEntity({ ...wolf, health: 12 });
    s.setTargetEntity(null);
    stop();
    expect([told, useGameStore.getState().targetEntity]).toEqual([2, null]);
  });
});
