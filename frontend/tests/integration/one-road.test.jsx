// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { followed } from '../../src/ui/following.js';
import { ObjectiveLine } from '../../src/ui/hud/Way.jsx';
import { GameMethods } from '../../src/GameMethods';

const HERE = { x: 0, y: 60, z: 0 };
/** A player past the first nights' story, with a shrine reached. */
const state = (more = {}) => ({ reachedShrines: ['0_0'], ...more });
const roadTo = (road) => { GameMethods.mission = { road: () => road, mark: () => road?.at ?? null }; };
afterEach(() => { cleanup(); vi.useRealTimers(); delete GameMethods.mission; });

describe('the way follows the one road', () => {
  it('the mission heard of leads, then the dragon, then nothing once it has fallen', () => {
    roadTo(null);
    expect(followed(state(), HERE, {}).kind, 'a mission nobody has heard of is no goal yet').toBe('blight');
    roadTo({ id: 'bell', at: { x: 0, z: -120 } });
    expect(followed(state(), HERE, {})).toEqual({ kind: 'mission', x: 0, z: -120 });
    roadTo({ id: 'pup', at: null });
    expect(followed(state(), HERE, {}), 'on a trail nothing points, least of all somewhere else').toBe(null);
    roadTo(null);
    expect(followed(state({ bossTier: 1, bossDefeated: true }), HERE, {})).toBe(null);
    roadTo({ id: 'pup', at: { x: 0, z: 40 } });
    expect(followed(state({ bossTier: 1 }), HERE, {}).kind).toBe('mission');
  });

  it('names the mission it leads to, over a bounty', () => {
    vi.useFakeTimers();
    roadTo({ id: 'bell', at: null });
    const { getByTestId } = render(<ObjectiveLine quests={[]} />);
    act(() => vi.advanceTimersByTime(1100));
    expect(getByTestId('objective-line').textContent).toMatch(/mission\.bell\.title|Sunken Bell/);
  });
});
