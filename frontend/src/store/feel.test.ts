import { expect, it, vi } from 'vitest';
import { useGameStore } from './useGameStore.tsx';

it('a chain of bursts lights the picture up less than three times a second, and one long light is one', () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  try {
    vi.advanceTimersByTime(5000);
    const s = useGameStore.getState, lit = () => performance.now() < s().bloomSpikeUntil;
    let flashes = 0, was = false;
    for (let ms = 0; ms < 3000; ms += 10) { vi.advanceTimersByTime(10); if (ms % 60 === 0) s().triggerBloomSpike(40); if (lit() && !was) flashes += 1; was = lit(); }
    expect(flashes).toBeGreaterThan(4);
    expect(flashes).toBeLessThan(9);
    vi.advanceTimersByTime(1000);
    s().triggerBloomSpike(900);
    vi.advanceTimersByTime(100);
    s().triggerBloomSpike(40);
    vi.advanceTimersByTime(700);
    expect(lit()).toBe(true);
  } finally { vi.useRealTimers(); }
});
