import { expect, it, vi } from 'vitest';
import { mayFlash } from '../net/gentle.ts';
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

it('the bloom never dips and rises again in one breath, a great swell is late and not lost, and others\' light keeps out of its way', () => {
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(5000);
    const s = useGameStore.getState, left = () => s().bloomSpikeUntil - performance.now(), rises: number[] = [];
    let was = 0, theirs = -Infinity;
    for (let ms = 0; ms < 6000; ms += 10) {
      vi.advanceTimersByTime(10);
      if (ms % 50 === 0) s().triggerBloomSpike(90);
      if (mayFlash()) { if (performance.now() - theirs > 80) rises.push(performance.now()); theirs = performance.now(); }
      const now = Math.max(0, Math.min(80, left()));
      if (now > was + 20) rises.push(performance.now());
      was = now;
    }
    const flashes = rises.filter((t, i) => !(t - rises[i - 1] <= 80));
    expect(flashes.length).toBeGreaterThan(8);
    for (const t of flashes) expect(flashes.filter((o) => o >= t && o < t + 1000).length).toBeLessThanOrEqual(3);
    s().triggerBloomSpike(900);
    vi.advanceTimersByTime(900);
    expect(left()).toBeGreaterThan(0);
  } finally { vi.useRealTimers(); }
});
