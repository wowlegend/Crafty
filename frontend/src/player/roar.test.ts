import { afterEach, expect, it, vi } from 'vitest';
import { tickWorldClock } from '../game/worldClock.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { askRoar } from './roar.ts';
import type { Self } from './self.ts';

afterEach(() => { vi.restoreAllMocks(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('a beast that was refused a drink a moment ago is still asked before it turns back', () => {
  let now = 100000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const said: string[] = [], p = { roar: { activeSince: -99 }, backAsked: -Infinity, roarAsked: false } as unknown as Self;
  useGameStore.setState({ beastFormActive: true, addNotification: (line) => { said.push(String(line)); } });
  tickWorldClock(now);
  notifyDenied('beast-drink');
  now += 500; tickWorldClock(now);
  expect(askRoar(p)).toBe(false);
  expect(said.at(-1)).toMatch(/turn back/);
});
