// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { twoFriends } from '../_support/friendsInMissions.js';
import { DECOY } from '../../src/game/mobPrey.ts';

/** What the world shares that is no mission's: its moments, its nights, its monsters' voices and what the ground does to them. */
let g;
beforeEach(async () => { g = await twoFriends(); }, 60000);
afterEach(() => g.stop());

it('a shrine\'s hold is at the same wave on a friend\'s bar as on the host\'s, with as many standing, and follows it', () => {
  g.guest.store.setState({ slowMoLostTotal: 480000 });
  g.run(200);
  g.host.store.setState({ shrineHold: { key: 'a', x: 0, y: 30, z: 0, startedAt: g.host.now(), wave: 1, left: 3, outsideSince: null } });
  g.run(3000);
  expect(g.guest.store.getState().shrineHold).toMatchObject({ key: 'a', wave: 1, left: 3 });
  g.host.store.setState((s) => ({ shrineHold: { ...s.shrineHold, wave: 3, left: 2 } }));
  g.run(3000);
  expect(g.guest.store.getState().shrineHold).toMatchObject({ key: 'a', wave: 3, left: 2 });
  expect(g.host.leaderNow()).toBe(g.host.now());
});

it('a friend who rises at a light scatters the siege round it, and one who rises where none burns, or did not fall near it, does not', async () => {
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
    g.guest.stand(0, 31, 8); // by the Hearth
    g.run(300);
    g.guest.emit('risen', 'lantern', 80, 0);
    g.run(300);
    expect(a.routed, 'on the word of one who is at the Hearth').toBeUndefined();
    g.guest.stand(60, 31, 0);
    g.run(300);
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

it('a siege is told to a friend by what has changed of it, and not all who came and fell again at every monster', () => {
  const link = g.host.play.link(g.host.play.friends[0].id), send = link.send, said = [];
  link.send = (m) => { said.push(JSON.stringify(m)); send(m); };
  const siege = { night: 7, theme: 'husks', blood: false, bearings: [0, 2], halfAngles: [0.4, 0.4], wave: 1, waves: 5, felled: [], alive: 0, members: [], captainId: null, placing: true };
  const tell = (more) => { Object.assign(siege, more); g.host.store.setState({ siege: { ...siege } }); g.run(50); };
  for (let i = 0; i < 50; i++) {
    tell({ members: [...siege.members, { id: i, wave: 0, role: 'wave', hunts: false, x: 40, z: 3 }], alive: siege.alive + 1 });
    if (i % 2) { tell({ felled: [...siege.felled, i] }); tell({ alive: siege.alive - 1 }); }
  }
  g.run(200);
  expect(g.guest.store.getState().siege).toEqual({ ...siege, members: [], felled: [] });
  const news = said.filter((m) => m.includes('"siege"'));
  expect(news.length, 'one for each who came or fell').toBe(75);
  expect(news.join('').length).toBeLessThan(75 * 300);
});

describe('a monster the host runs', () => {
  const near = (more) => { const e = g.host.mob('zombie', 5, 6, 0, more); g.guest.stand(2, 31, 0); g.run(900); return e; };
  const voices = () => g.guest.heard.filter((name) => /zombie/.test(name));

  it('is thrown by a friend\'s blow', () => {
    const e = near({ health: 500, maxHealth: 500, rushing: true, act: 'leap', actPhase: 'go', actAt: 7 });
    g.run(500);
    const theirs = [...g.guest.mobsQuery.entities].find((m) => m.id === e.id);
    g.guest.GameMethods.damageMob(e.id, 5, 'physical', 'player');
    g.guest.slideMob(theirs, 1, 0, 1.5, g.guest.now());
    const { x } = theirs.slide;
    expect(x, 'SETUP: the blow moves it').toBeGreaterThan(0.5);
    g.run(300);
    expect(e.slide?.x).toBeCloseTo(x, 3);
    expect(e.foiledAt, 'out of the air, its leap bites nobody').toBe(7);
    expect(theirs.slide ?? null, 'and it is not thrown twice').toBe(null);
  });

  it('says on a friend\'s screen whom it is after: them, the host, or a likeness', () => {
    const e = near({ isAggro: true });
    const [theirs] = g.guest.mobsQuery.entities;
    for (const prey of [undefined, 0, 1, DECOY]) {
      e.prey = prey;
      g.run(200);
      expect([theirs.isAggro, theirs.prey]).toEqual([true, prey]);
    }
  });

  it('gives a friend no tell of a hop, which is no blow', () => {
    const e = g.host.mob('skeleton', 6, 6, 0, { isAggro: true, prey: 1 });
    g.guest.stand(2, 31, 0);
    g.run(900);
    const [theirs] = g.guest.mobsQuery.entities;
    const told = (act) => { Object.assign(e, { act, windupUntil: g.host.now() + 700, windupMs: 700 }); g.run(200); return theirs.windupUntil > g.guest.now(); };
    expect([told('hop'), told('shoot')]).toEqual([false, true]);
  });

  it('is held by a friend\'s ice as long as the ice says, however long either has stood in a menu', () => {
    g.run(4000);
    g.host.store.setState({ slowMoLostTotal: 1000 });
    g.guest.store.setState({ slowMoLostTotal: 2500 });
    g.run(200);
    const e = near();
    Object.assign([...g.guest.mobsQuery.entities].find((m) => m.id === e.id), { spellSlowMult: 0.4, spellSlowUntil: g.guest.now() + 900 });
    g.run(300);
    expect(e.spellSlowMult).toBe(0.4);
    expect(e.spellSlowUntil).toBeGreaterThan(g.host.now());
    expect(e.spellSlowUntil).toBeLessThan(g.host.now() + 1000);
  });

  it('a friend\'s parry of it is known for one where it is run, though it reels there already', () => {
    g.run(4000);
    const e = near(), theirs = [...g.guest.mobsQuery.entities].find((m) => m.id === e.id);
    e.staggerUntil = g.host.now() + 4000;
    g.run(300);
    expect(e.parriedAt).toBe(undefined);
    theirs.parriedAt = g.guest.now();
    g.run(300);
    const at = e.parriedAt;
    expect(at).toBeGreaterThan(g.host.now() - 300);
    g.run(900);
    expect(e.parriedAt, 'and told once').toBe(at);
  });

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

  // At any moment between two packets: one that crosses it on its way must not undo it.
  it.each([0, 20, 40, 60])('is slowed by a friend\'s ice and hunts when their page says it does, %i ms on', (ms) => {
    const e = near();
    const [theirs] = g.guest.mobsQuery.entities;
    Object.assign(theirs, { spellSlowMult: 0.4, spellSlowUntil: performance.now() + 1000 });
    g.run(300);
    expect(e.spellSlowMult).toBe(0.4);
    expect(e.spellSlowUntil).toBeGreaterThan(performance.now());
    expect(e.isAggro).toBe(false);
    g.run(ms);
    theirs.isAggro = true;
    g.run(300);
    expect(e.isAggro).toBe(true);
  });
});
