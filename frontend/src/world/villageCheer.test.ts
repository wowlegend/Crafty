// The village cheers whoever held the night: as the siege breaks, and at a dawn the fire lived to see. Nobody in step, and it ends.
import { expect, it } from 'vitest';
import { advance } from '../game/clock.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { cheering, hearVictories } from './villageCheer.ts';

let wall = 0;
const wait = (ms: number) => { for (let t = 0; t < ms; t += 50) { wall += 50; advance(wall, wall, false, 1); } };
const stamps = (ms: number) => { const seen = Array.from({ length: 7 }, () => new Set<number>()); for (let t = 0; t < ms; t += 50) { wait(50); seen.forEach((s, i) => { const at = cheering(i); if (at !== null) { expect(at).toBeLessThanOrEqual(worldNow()); s.add(at); } }); } return seen; };

it('cheers a night that was held, each in their own time, and is done after a while', () => {
  const stop = hearVictories();
  wait(1000);
  expect(cheering(0)).toBe(null);
  useGameStore.setState({ isAlive: true, hearthLit: true, hearthFlame: 0 } as never);
  emit(EVENTS.dawn, 1, 0);
  expect(stamps(2000).every((s) => s.size === 0), 'the fire went out').toBe(true);
  useGameStore.setState({ hearthFlame: 0.6 } as never);
  emit(EVENTS.dawn, 1, 0);
  const seen = stamps(20_000);
  for (const s of seen) { expect(s.size).toBeGreaterThan(2); expect(s.size).toBeLessThan(6); }
  expect(new Set(seen.map((s) => [...s][1])).size).toBeGreaterThan(4);
  expect(cheering(0)).toBe(null);
  emit(EVENTS.siegeBroken, 1, 9);
  expect(stamps(12_000).every((s) => s.size > 0)).toBe(true);
  stop();
  emit(EVENTS.siegeBroken, 1, 9);
  expect(stamps(2000).every((s) => s.size === 0)).toBe(true);
});
