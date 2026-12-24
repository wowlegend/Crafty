// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { followed } from '../../src/ui/following.js';
import { ObjectiveLine } from '../../src/ui/hud/Way.jsx';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';

const HERE = { x: 0, y: 60, z: 0 };
/** A player whose first night is behind them. */
const state = (more = {}) => ({ questSpine: { index: 3 }, missions: {}, ...more });
const roadTo = (road) => { GameMethods.mission = { road: () => road, mark: () => road?.at ?? null }; };
afterEach(() => { cleanup(); vi.useRealTimers(); delete GameMethods.mission; });

describe('the way follows the one road', () => {
  it('the mission heard of leads, on a trail nothing does, and with a piece won it is home', () => {
    roadTo(null);
    expect(followed(state(), HERE, {}), 'a mission nobody has heard of is no goal yet').toBe(null);
    roadTo({ id: 'bell', at: { x: 0, z: -120 } });
    expect(followed(state(), HERE, {})).toEqual({ kind: 'mission', x: 0, z: -120 });
    roadTo({ id: 'pup', at: null });
    expect(followed(state(), HERE, {}), 'on a trail nothing points, least of all somewhere else').toBe(null);
    expect(followed(state({ missions: { bell: { done: true } } }), HERE, {}).kind).toBe('home');
  });

  it('names what to do, over a bounty', () => {
    vi.useFakeTimers();
    useGameStore.setState(state({ missions: { bell: { heard: true } }, hearthLit: true }));
    roadTo({ id: 'bell', at: null });
    const { getByTestId } = render(<ObjectiveLine quests={[]} />);
    act(() => vi.advanceTimersByTime(1100));
    expect(getByTestId('road-line').textContent).toMatch(/road\.bell|Sunken Bell/);
  });
});
