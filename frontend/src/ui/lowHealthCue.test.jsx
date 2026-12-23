// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.jsx';

const beat = vi.fn();
vi.mock('../SoundManager', () => ({ useGameSounds: () => ({ playHeartbeat: beat }) }));
const { default: HeartbeatAudio } = await import('./HeartbeatAudio.jsx');
const { default: LowHealthVignette } = await import('./LowHealthVignette.jsx');

// The danger cue is for a player who can still die: under YOU DIED the store keeps 0 HP until Respawn, and 0 HP is the
// worst danger there is.
beforeEach(() => { vi.useFakeTimers(); beat.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState()); });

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
});
