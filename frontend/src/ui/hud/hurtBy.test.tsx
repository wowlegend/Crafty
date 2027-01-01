// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EVENTS, emit } from '../../game/eventBus.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { Vitals } from './Vitals.tsx';

vi.mock('../../game/whoStruck.ts', () => ({ whoStruck: (key: string) => (key === 'mob:7' ? { type: 'moss_brute', id: 7 } : null) }));
afterEach(cleanup);
/** Takes `n` of a hundred, as store/hero.ts does: the health first, and then the news of whose blow it was. */
const loses = (n: number, key: string) => act(() => { useGameStore.setState((s) => ({ playerHealth: s.playerHealth - n })); emit(EVENTS.playerHurt, key, n); });

it('a heavy blow says whose it was, and a scratch or a fall says nothing', () => {
  useGameStore.setState({ playerHealth: 100, maxHealth: 100 });
  render(<Vitals />);
  loses(5, 'mob:7');
  loses(40, 'fall');
  expect(screen.queryByTestId('hurt-by')).toBeNull();
  loses(20, 'mob:7');
  expect(screen.getByTestId('hurt-by').textContent).toMatch(/^Moss Brute/);
});
