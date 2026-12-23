import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, onAct, setNetRole, leadsWorld, inSession } from './role.js';
import { players, nearestPlayer, anyPlayerWithin, setFriends } from './players.js';
import { SHARED_STATE, SHARED_MOMENTS } from './shared.js';
import { setPlayerPoint, clearPlayerPoint } from '../game/playerPoint.js';
import { useGameStore } from '../store/useGameStore';
import { EVENTS } from '../game/eventBus.js';

let off = null;
afterEach(() => { off?.(); off = null; setNetRole('solo'); setFriends([]); clearPlayerPoint(); });

describe('who leads the world', () => {
  it('a player alone leads it, and an action runs at once', () => {
    const rung = vi.fn();
    off = onAct('test.ring', rung);
    expect(leadsWorld()).toBe(true);
    expect(inSession()).toBe(false);
    expect(act('test.ring', { bell: 2 })).toBe(true);
    expect(rung).toHaveBeenCalledWith({ bell: 2 }, expect.objectContaining({ self: true, x: expect.any(Number) }));
  });

  it("a guest's action goes to the leader and changes nothing here", () => {
    const rung = vi.fn();
    const send = vi.fn(() => true);
    off = onAct('test.ring', rung);
    setNetRole('guest', send);
    expect(leadsWorld()).toBe(false);
    act('test.ring', { bell: 2 });
    expect(send).toHaveBeenCalledWith('test.ring', { bell: 2 });
    expect(rung).not.toHaveBeenCalled();
  });

  it('an action has one owner', () => {
    off = onAct('test.ring', () => {});
    expect(() => onAct('test.ring', () => {})).toThrow(/already/);
  });
});

describe('everyone in the world', () => {
  it('is the player at this browser when alone', () => {
    setPlayerPoint({ x: 10, y: 20, z: 30 });
    expect(players()).toHaveLength(1);
    expect(players()[0]).toMatchObject({ self: true, x: 10, z: 30 });
  });

  it('finds the nearest living friend', () => {
    setPlayerPoint({ x: 0, y: 20, z: 0 });
    const near = { id: 1, self: false, x: 50, y: 20, z: 0, alive: true };
    setFriends([near]);
    expect(nearestPlayer(48, 0).player).toBe(near);
    expect(anyPlayerWithin(48, 0, 5)).toBe(true);
    near.alive = false;
    expect(anyPlayerWithin(48, 0, 5)).toBe(false);
  });
});

it('every shared key is a store field and every shared moment an event', () => {
  const state = useGameStore.getInitialState();
  for (const k of SHARED_STATE) expect(state, k).toHaveProperty(k);
  for (const m of SHARED_MOMENTS) expect(Object.values(EVENTS)).toContain(m);
});
