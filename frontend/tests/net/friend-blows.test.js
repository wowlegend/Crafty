// What a friend's blow does to a monster that another page runs (net/mobSync.ts) is what the blow of whoever runs it does: two whole copies of the game in
// one world (tests/_support/twoPlayers.js), and what the monster is worth to a blow is asked of each in turn.
import { afterAll, beforeEach, expect, it } from 'vitest';
import { twoPlayers } from '../_support/twoPlayers.js';

const w = await twoPlayers();
afterAll(() => w.end?.());
beforeEach(async () => {
  for (const p of w.both) {
    p.store.setState({ isAlive: true, playerHealth: p.S().maxHealth, isPlayerInvincible: () => true });
    for (const e of [...p.game.ecs.mobsQuery.entities]) p.game.ecs.ecs.remove(e);
    p.game.session.currentPlay().mobs.known.clear();
  }
  w.host.store.setState({ gameTime: 100, isDay: true, hearthLit: true });
  w.host.go({ x: 0, z: 0 }); w.friend.go({ x: 8, z: 0 });
  await w.seconds(0.3);
});
/** It thinks of nothing and stays where it is put, between the two. */
const STILL = { speed: 0, readyAt: Infinity };

it('a friend\'s blow on one in plate or behind a shield does what the host\'s does, and a shield they broke is broken for both', async () => {
  const { host, friend } = w, now = () => host.game.clock.worldNow();
  /** What a blow of `who`'s takes from one between the two that wears `trait` and looks along `turn`, and what it wears then on the page of either. */
  const takes = async (who, trait, turn, damage, type, struck = false) => {
    const id = host.spawn('zombie', 4, 0, { trait, maxHealth: 1000, health: 1000, ...STILL });
    await w.seconds(0.5);
    if (struck) Object.assign(host.mob(id), { act: 'slam', actPhase: 'rest', actAt: now(), lastAttackTime: now() }); // as game/mobBrain.ts perform leaves it
    await w.seconds(0.2);
    for (const p of w.both) p.mob(id).rotation = turn;
    who.hit(id, damage, type);
    await w.seconds(0.4);
    const e = host.mob(id), left = [who.mob(id), e].map((m) => m.trait ?? null);
    host.game.ecs.ecs.remove(e);
    return [1000 - e.health, ...left];
  };
  const toHost = -Math.PI / 2, toFriend = Math.PI / 2;
  for (const [open, took] of [[false, 22], [true, 160]]) for (const who of w.both) expect(await takes(who, 'plate', toHost, 100, 'physical', open), `${who.name}, open: ${open}`).toEqual([took, 'plate', 'plate']);
  expect(await takes(friend, 'ward', toHost, 20), 'from behind it').toEqual([20, 'ward', 'ward']);
  expect(await takes(friend, 'ward', toHost, 20, 'fireball'), 'a spell from behind it').toEqual([20, 'ward', 'ward']);
  expect(await takes(friend, 'ward', toFriend, 20), 'on the shield').toEqual([6, 'ward', 'ward']);
  expect(await takes(friend, 'ward', toFriend, 200), 'a great blow on the shield').toEqual([200, null, null]);
  expect(await takes(friend, 'ward', toHost, 200), 'a great blow past it').toEqual([200, 'ward', 'ward']);
});

it('a creature that a friend would have lies there beaten at the blow that would have killed it, on both screens, till they mean to end it', async () => {
  const { host, friend } = w;
  let kind = null;
  for (const p of w.both) {
    const { registerCreatureTypes, CREATURE_IDS } = await p.page.load('/src/game/creatures.ts');
    registerCreatureTypes();
    [kind] = CREATURE_IDS;
    p.store.setState({ binds: p === friend ? 2 : 0 }); // the host has no use for it
  }
  const { isBeaten, SAFE_MS } = await friend.page.load('/src/game/spare.ts');
  const lies = (p, id) => { const e = p.mob(id); return !!e && isBeaten(e, p.game.clock.worldNow()); };
  const stand = async () => { const id = host.spawn(kind, 4, 0, { maxHealth: 60, health: 60, ...STILL }); await w.seconds(0.5); return id; };
  const id = await stand();
  friend.hit(id, 500);
  await w.seconds(0.6);
  expect([lies(host, id), lies(friend, id), friend.mob(id)?.health]).toEqual([true, true, 1]);
  friend.game.methods.GameMethods.damageMob(id, 50, 'fireball', 'player-dot', true); // what still burns on it
  await w.seconds(SAFE_MS / 1000);
  expect(lies(host, id)).toBe(true);
  friend.hit(id, 50);
  await w.seconds(0.4);
  expect(host.mob(id)).toBeUndefined();
  const other = await stand();
  host.hit(other, 500);
  await w.seconds(0.4);
  expect(host.mob(other), 'one that nobody who struck it wants').toBeUndefined();
});

it('one that comes apart when it falls does so whoever ran it, and however far from the host', async () => {
  const { host, friend } = w;
  const falls = async (x) => {
    friend.go({ x: x + 4, z: 0 });
    await w.seconds(0.5);
    const runner = x > 60 ? friend : host, id = runner.spawn('zombie', x, 0, { affix: 'split', maxHealth: 100, health: 100, ...STILL });
    await w.seconds(1.5);
    expect([!!friend.mob(id)?.remote, !!host.mob(id)], `SETUP: ${x} m from the host`).toEqual([x < 60, x < 96]);
    friend.hit(id, 9999);
    await w.seconds(1);
    const small = friend.mobs().filter((e) => e.type === 'zombie' && e.missionSize < 1);
    for (const p of w.both) for (const e of [...p.game.ecs.mobsQuery.entities]) p.game.ecs.ecs.remove(e);
    return small.length;
  };
  expect([await falls(4), await falls(80), await falls(150)]).toEqual([2, 2, 2]);
});

it('a great one\'s second half that began beside a friend is not begun again beside the host', async () => {
  const { host, friend } = w, shades = (p) => p.mobs().filter((e) => e.type === 'duskhound').length;
  friend.go({ x: 90, z: 0 });
  await w.seconds(0.5);
  const id = host.spawn('zombie', 60, 0, { great: 'mirror', maxHealth: 1000, health: 1000, isAggro: true, ...STILL, speed: 2 });
  host.mob(id).position.x = 86;
  await w.seconds(1.5);
  expect([!!friend.mob(id).remote, !!host.mob(id).remote], 'SETUP: the friend runs it').toEqual([false, true]);
  friend.mob(id).health = 400;
  await w.seconds(1.5);
  const { speed } = friend.mob(id);
  expect([shades(friend), speed > 2]).toEqual([2, true]);
  friend.go({ x: -200, z: 0 }); host.go({ x: 84, z: 0 });
  await w.seconds(3);
  expect([!!host.mob(id).remote, host.mob(id).missionAct2, shades(host), host.mob(id).speed]).toEqual([false, true, 2, speed]);
});
