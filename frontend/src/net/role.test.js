import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, onAct, setNetRole, leadsWorld, inSession } from './role.js';
import { players, nearestPlayer, anyPlayerWithin, inCompany, onCompany, setFriends } from './players.js';
import { setPlayerPoint, clearPlayerPoint } from '../game/playerPoint.js';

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

  it('whoever asked hears the first friend come and the last one go', () => {
    const a = { id: 1, self: false, x: 0, y: 0, z: 0, alive: true }, b = { ...a, id: 2 }, heard = [];
    off = onCompany(() => heard.push(inCompany()));
    for (const friends of [[a], [a, b], [b], []]) setFriends(friends);
    expect(heard).toEqual([true, false]);
  });
});
