// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { twoFriends } from '../_support/friendsInMissions.js';
import { holdProgress } from '../../src/night/shrineHold.js';
import { applyZoneEffects } from '../../src/game/elementZones.js';

/** What the world shares that is no mission's: its moments, its nights, its monsters' voices and what the ground does to them. */
let g;
beforeEach(async () => { g = await twoFriends(); }, 60000);
afterEach(() => g.stop());

it('a shrine\'s hold is as far along on a friend\'s bar as on the host\'s, however long each page has been open', () => {
  g.guest.store.setState({ slowMoLostTotal: 480000 });
  g.run(200);
  g.host.store.setState({ shrineHold: { key: 'a', x: 0, y: 30, z: 0, startedAt: g.host.now(), durationMs: 45000, outsideSince: null } });
  g.run(9000);
  const there = holdProgress(g.host.store.getState().shrineHold, g.host.now());
  expect(there).toBeCloseTo(0.2, 2);
  expect(holdProgress(g.guest.store.getState().shrineHold, g.guest.leaderNow())).toBeCloseTo(there, 2);
  expect(g.host.leaderNow()).toBe(g.host.now());
});

it('a friend who rises at a light scatters the siege round it, and one who rises where none burns does not', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const stops = [g.host, g.guest].map((b) => b.startSiege());
  try {
    g.host.store.setState({ hearthLit: true, hearthFlame: 1, isDay: false, nightCount: 1, getMobGroundLevel: () => 30, lanterns: [{ x: 80, y: 31, z: 0 }], gameTime: 600 });
    g.host.emit('nightfall', 1);
    const marchers = () => g.host.mobsQuery.entities.filter((e) => e.siegeRole);
    for (let i = 0; i < 60 && marchers().length < 2; i++) { g.host.store.setState((s) => ({ gameTime: s.gameTime + 2.5 })); g.run(100); vi.advanceTimersByTime(1000); }
    expect(marchers().length, 'the night sent nobody').toBeGreaterThan(1);
    const [a, b] = marchers();
    a.position.set(83, 30, 0);
    b.position.set(-83, 30, 0);
    g.guest.emit('risen', 'lantern', -80, 0);
    g.guest.emit('risen', 'lantern', 80, 0);
    g.run(300);
    expect(a.routed).toBe(true);
    expect(b.routed).toBeUndefined();
  } finally {
    for (const stop of stops) stop();
    vi.useRealTimers();
  }
});

describe('a monster the host runs', () => {
  const near = (more) => { const e = g.host.mob('zombie', 5, 6, 0, more); g.guest.stand(2, 31, 0); g.run(900); return e; };
  const voices = () => g.guest.heard.filter((name) => /zombie/.test(name));

  it('snarls on a friend\'s screen when it notices them, and dies aloud', () => {
    const e = near();
    expect(voices()).toEqual([]);
    e.isAggro = true;
    g.run(3000);
    expect(voices()).toEqual(['aggroGrowl:zombie']);
    g.host.GameMethods.damageMob(5, 5000, 'physical', 'player');
    g.run(300);
    expect(voices()).toEqual(['aggroGrowl:zombie', 'death:zombie']);
  });

  it('is heard though another too far off to hear has only now noticed somebody', () => {
    const far = g.host.mob('skeleton', 6, 45, 0), e = near();
    far.isAggro = true;
    g.run(300);
    e.isAggro = true;
    g.run(300);
    expect(voices()).toEqual(['aggroGrowl:zombie']);
  });

  it('does not snarl again for a friend who walks up while it hunts', () => {
    near({ isAggro: true });
    g.run(3000);
    expect(voices()).toEqual([]);
  });

  // At any moment between two packets: one that crosses the lure on its way must not undo it.
  it.each([0, 20, 40, 60])('is slowed by a friend\'s ice and turned by their lure, %i ms on', (ms) => {
    const e = near();
    const paint = (kind) => applyZoneEffects([{ kind, pos: { x: 6, y: 30, z: 0 }, radius: 3 }], [...g.guest.mobsQuery.entities], () => {});
    paint('frozen');
    g.run(300);
    expect(e.spellSlowMult).toBe(0.4);
    expect(e.spellSlowUntil).toBeGreaterThan(performance.now());
    expect(e.isAggro).toBe(false);
    g.run(ms);
    paint('resonant');
    g.run(300);
    expect(e.isAggro).toBe(true);
  });
});
