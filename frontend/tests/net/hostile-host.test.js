import { afterAll, beforeAll, expect, it } from 'vitest';
import { twoPlayers } from '../_support/twoPlayers.js';

// What a host whose page is not the game's can do to who visits: their character is their own and goes home with them, so it has no say in that.
const w = {};
beforeAll(async () => { Object.assign(w, await twoPlayers()); }, 60_000);
afterAll(() => w.end?.());

it('takes nothing out of a visitor\'s bag and puts nothing in it by a word on a chest they never touched', async () => {
  const { host, friend } = w;
  friend.give('Diamond', 40).give('Iron Sword', 2);
  await w.seconds(0.5);
  const had = { ...friend.bag() };
  host.game.session.currentPlay().link(friend.at().id).send({ t: 'chest', k: '900_40_900', r: null, b: friend.at().id, x: { Diamond: -999999, 'Iron Sword': -999999, stone: 999999 } });
  await w.seconds(0.5);
  expect(friend.bag()).toEqual(had);
}, 60_000);

it('leaves no more in a visitor\'s save at home than they did there', async () => {
  const { host, friend } = w, size = () => Array.from({ length: friend.disk.length }, (_, i) => friend.disk.getItem(friend.disk.key(i)).length).reduce((a, b) => a + b, 0);
  friend.save();
  const before = size(), own = host.S()._sessionWorldId;
  host.store.setState({ _sessionWorldId: 'x'.repeat(4_000_000) });
  await w.join();
  host.store.setState({ _sessionWorldId: own });
  expect(friend.save()).toBe(true);
  expect(size() - before).toBeLessThan(100_000);
}, 60_000);
