// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.jsx';
import { setActive } from '../input/inputState.js';
import { MotionProvider } from './MotionProvider.jsx';

const beat = vi.fn();
vi.mock('../audio/SoundManager', () => ({ useGameSounds: () => ({ playHeartbeat: beat }) }));
const { default: HeartbeatAudio } = await import('./HeartbeatAudio.jsx');
const { default: LowHealthVignette } = await import('./LowHealthVignette.jsx');

// The danger cue is for a player who is playing and can still die: under YOU DIED the store keeps 0 HP until Respawn, and
// 0 HP is the worst danger there is.
beforeEach(() => { vi.useFakeTimers(); beat.mockClear(); setActive(true); useGameStore.setState({ gameStarted: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); setActive(false); useGameStore.setState(useGameStore.getInitialState()); });

describe('the low-health cue', () => {
  it('beats and reddens at 10% health, and stops at death', () => {
    useGameStore.setState({ playerHealth: 10, maxHealth: 100, isAlive: true });
    const { container } = render(<><HeartbeatAudio /><LowHealthVignette /></>);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(beat.mock.calls.length, 'no heartbeat at 10% health').toBeGreaterThan(2);
    expect(container.childElementCount, 'no red edge at 10% health').toBe(1);

    act(() => { useGameStore.setState({ playerHealth: 0, isAlive: false }); });
    beat.mockClear();
    act(() => { vi.advanceTimersByTime(10000); });
    expect(beat, 'the heart beats on under YOU DIED').not.toHaveBeenCalled();
    expect(container.childElementCount, 'the red edge stays under YOU DIED').toBe(0);
  });

  it('holds its breath while the game is paused and on the title, and beats again on the way back', () => {
    useGameStore.setState({ playerHealth: 10, maxHealth: 100, isAlive: true });
    const { container } = render(<><HeartbeatAudio /><LowHealthVignette /></>);
    const beatsIn = (ms) => { beat.mockClear(); act(() => { vi.advanceTimersByTime(ms); }); return beat.mock.calls.length; };
    expect(beatsIn(3000), 'SETUP: no heartbeat in play').toBeGreaterThan(2);

    act(() => { setActive(false); });
    expect(beatsIn(5000), 'the heart beats on behind Settings').toBe(0);
    expect(container.childElementCount, 'the red edge stays behind Settings').toBe(0);
    act(() => { setActive(true); });
    expect(beatsIn(3000), 'no heartbeat after the pause').toBeGreaterThan(2);

    act(() => { useGameStore.setState({ gameStarted: false }); });
    expect(beatsIn(5000), 'the title of a save made hurt beats').toBe(0);
  });

  it('stands still under Reduced Motion', () => {
    useGameStore.setState({ playerHealth: 10, maxHealth: 100, isAlive: true, reducedMotion: true });
    const { container } = render(<MotionProvider><LowHealthVignette /></MotionProvider>);
    const edge = () => Number(container.firstChild.style.opacity);
    const first = edge();
    expect(first, 'no red edge at 10% health').toBeGreaterThan(0.1);
    act(() => { vi.advanceTimersByTime(400); });
    expect(edge()).toBe(first);
  });
});
