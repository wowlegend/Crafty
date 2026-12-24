// Who came and how they went, as each player in the world is told it.
import { afterEach, expect, it, vi } from 'vitest';

const wire = () => ({ rtt: 0, toldAt: -Infinity, onMessage: null, onFast: null, onClose: null, sent: [], send(m) { this.sent.push(m); }, sendFast() {}, close() { this.onClose?.(); } });
let play, news;
/** A page of its own, `host` or not, and what it is told of the others. */
async function page(host, card = 0) {
  vi.resetModules();
  const { createPlay } = await import('./play.ts');
  news = [];
  play = createPlay({ host, card: { name: [card, card], colour: card }, changed() {}, said: (what, by) => news.push([what, by.name[0]]) });
}
afterEach(() => play.stop());

it('a friend whose line fell silent did not go home, and one who said goodbye or was asked to leave did, for the host and for the others', async () => {
  await page(true);
  const links = [1, 2, 3, 4].map((n) => { const link = wire(); play.let(link, { name: [n, n], colour: n }, () => {}); link.onMessage({ t: 'here' }); return link; });
  const ids = play.friends.map((f) => f.id);
  news = [];
  links[0].close(); // as net/link.ts does by itself after twelve seconds without a word
  links[1].onMessage({ t: 'bye', r: 'left' });
  play.sendHome(ids[2]);
  links[2].close();
  expect(news).toEqual([['lost', 1], ['left', 2], ['left', 3]]);
  expect(links[3].sent.filter((m) => m.t === 'left')).toEqual([{ t: 'left', i: ids[0], r: 'lost' }, { t: 'left', i: ids[1] }, { t: 'left', i: ids[2] }]);
});

it('a guest is told of a friend who comes once they are there, of nobody who was there before, and of no going by one who never got in', async () => {
  await page(false, 1);
  const link = wire(), { encodeState } = await import('./codec.ts');
  let seq = 0;
  const seen = (...ids) => link.onFast(encodeState({
    seq: (seq += 1), time: seq * 50, world: 0, origin: { x: 0, y: 0, z: 0 }, mobs: [], boss: null,
    players: ids.map((id) => ({ id, x: 0, y: 30, z: 0, yaw: 0, pitch: 0, flags: 1, health: 1, swings: 0, step: 0, guard: 0, casts: 0, spell: 0, hurts: 0 })),
  }));
  play.enter(link, { id: 1, players: [{ id: 0, name: [9, 9], colour: 0 }, { id: 2, name: [2, 2], colour: 2 }], state: {} });
  seen(0, 2);
  for (const id of [3, 4]) link.onMessage({ t: 'join', f: { id, name: [id, id], colour: id } });
  expect(news, 'they are still on their way').toEqual([]);
  seen(0, 2, 3);
  seen(0, 2, 3);
  expect(news).toEqual([['join', 3]]);
  for (const i of [2, 3, 4]) link.onMessage({ t: 'left', i });
  expect(news.slice(1)).toEqual([['left', 2], ['left', 3]]);
});
