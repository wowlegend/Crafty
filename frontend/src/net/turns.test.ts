// What a friend's or a stranger's packets may switch on and off in the body that is drawn for them, however fast their page says it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mobsQuery } from '../ecs/world.ts';
import { mayLight } from '../game/flashes.ts';
import { tickWorldClock } from '../game/worldClock.ts';
import { encodeState, M, P, type MobState, type PlayerState } from './codec.ts';
import type { Link } from './link.ts';
import type { Message } from './messages.ts';
import { BREATH_MS, createPlay } from './play.ts';

const HERE = P.alive | P.grounded | P.playing;
let play: ReturnType<typeof createPlay>, link: Link, seq = 0, said: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(5000);
  mayLight('great', -1e9);
  said = [];
  link = { open: Promise.resolve(), rtt: 0, toldAt: -Infinity, every: 100, onMessage: null, onFast: null, onClose: null, send() {}, sendFast() {}, close() {} } as unknown as Link;
  play = createPlay({ host: false, led: {}, card: { name: [0, 0], colour: 0 }, changed() {}, said: (what) => { said.push(what); } });
  play.enter(link, { id: 1, players: [{ id: 2, name: [1, 1], colour: 1 }, { id: 3, name: [2, 1], colour: 2 }], state: {} });
  play.here();
});
afterEach(() => { play.stop(); vi.useRealTimers(); });

const tell = (msg: Message) => link.onMessage!(msg as never);
const packet = (o: Partial<PlayerState>, mobs: MobState[] = []) => link.onFast!(encodeState({ seq: ++seq, time: performance.now(), origin: { x: 0, y: 0, z: 0 }, mobs,
  players: [2, 3].map((id) => ({ id, x: 0, y: 2, z: id, yaw: 0, pitch: 0, flags: HERE, health: 1, swings: 0, step: 0, guard: 0, casts: 0, spell: 0, hurts: 0, ...o })) }));
/** `ms` of packets ten times a second; `see` each hundredth. */
function run(ms: number, say: (n: number) => Partial<PlayerState>, see: () => void = () => {}) {
  for (let t = 0, n = 0; t < ms; t += 10) { if (t % 100 === 0) packet(say(n++)); vi.advanceTimersByTime(10); play.tick(performance.now()); see(); }
}

it('a changed page makes no body, hand, heart or breath come and go fast enough to be a danger', () => {
  tell({ t: 'look', i: 2, w: null, l: 1, b: 'dragon', h: 0 } as Message);
  tell({ t: 'look', i: 3, w: null, l: 1, b: 'arcane', h: 0 } as Message);
  packet({});
  const lights = new Set<number>(), was = play.friends.map((f) => ({ alive: f.alive, gliding: f.gliding, casts: f.castAt })), turns = [0, 0, 0];
  run(6000, (n) => ({ casts: n + 1, hurts: n + 1, swings: n + 1, flags: HERE ^ (n & 1 ? P.alive | P.gliding | P.heavy : 0) }), () => {
    play.friends.forEach((f, i) => {
      if (f.alive !== was[i].alive) turns[0] += 1;
      if (f.gliding !== was[i].gliding) turns[1] += 1;
      if (f.castAt !== was[i].casts) turns[2] += 1;
      was[i] = { alive: f.alive, gliding: f.gliding, casts: f.castAt };
      for (const at of [f.litAt, f.whiteAt]) if (at > 5000) lights.add(at);
    });
  });
  const at = [...lights].sort((a, b) => a - b).filter((t, i, all) => !(t - all[i - 1] <= 70));
  expect(at.length).toBeGreaterThan(4);
  for (const t of at) expect(at.filter((o) => o >= t && o < t + 1000).length).toBeLessThanOrEqual(3);
  expect(turns[0]).toBeLessThanOrEqual(2 * 10);
  expect(turns[1]).toBeLessThanOrEqual(2 * 12);
  expect(turns[2]).toBeGreaterThan(20);
  expect(turns[2] / 2 / 6).toBeLessThanOrEqual(3);
});

it('a dragon that breathes is seen to at once, and burns on without a gap till they stop', () => {
  tell({ t: 'look', i: 2, w: null, l: 1, b: 'dragon', h: 0 } as Message);
  packet({});
  const [f] = play.friends;
  let breaths = 0, on = false;
  run(3000, (n) => ({ swings: 1 + Math.floor(n / 6) }), () => { const now = performance.now() - f.fireAt < BREATH_MS; if (now && !on) breaths += 1; on = now; });
  expect(breaths).toBe(1);
  expect(on).toBe(true);
});

it('who falls, casts or strikes at an honest pace is seen to within the packet, and the last word always comes', () => {
  packet({});
  const [f] = play.friends;
  vi.advanceTimersByTime(1000);
  packet({ flags: HERE & ~P.alive });
  expect(f.alive).toBe(false);
  packet({});
  expect(f.alive).toBe(false);
  run(700, () => ({}));
  expect(f.alive).toBe(true);
  for (let n = 1; n < 8; n++) { packet({ casts: n, swings: n, spell: n % 4 }); expect([f.casts, f.swings, f.castAt]).toEqual([n, n, performance.now()]); vi.advanceTimersByTime(330); }
  packet({ casts: 9 });
  packet({ casts: 10 });
  run(500, () => ({ casts: 10 }));
  expect(f.casts).toBe(10);
});

it('the level over a head only rises, a little and seldom', () => {
  const look = (l: number) => tell({ t: 'look', i: 2, w: null, l, b: null, h: 0 } as Message), [f] = play.friends;
  look(12);
  expect(f.level).toBe(12);
  const seen = new Set<number>();
  for (let i = 0; i < 100; i++) { vi.advanceTimersByTime(250); look(i % 2 ? 999 : 0); play.tick(performance.now()); seen.add(f.level); }
  expect([...seen]).toEqual([12]);
  look(16);
  for (let i = 0; i < 260; i++) { vi.advanceTimersByTime(250); play.tick(performance.now()); seen.add(f.level); }
  expect([...seen]).toEqual([12, 15, 16]);
});

it('one who is hidden waves, points and casts at nobody', () => {
  run(200, () => ({}));
  play.about(2, 'hide');
  tell({ t: 'emote', i: 2, k: 'wave' } as Message);
  tell({ t: 'ping', i: 2, p: [0, 2, 0] } as Message);
  expect([said, play.friends[0].emote]).toEqual([[], null]);
  tell({ t: 'emote', i: 3, k: 'wave' } as Message);
  expect(said).toEqual(['emote']);
  // Nor do they take any light from the player: the other one still does.
  const lit = (id: number) => { play.friends.forEach((f) => { f.litAt = 0; }); run(2000, (n) => ({ casts: n + 1 })); return play.friends.find((f) => f.id === id)!.litAt > 0; };
  expect([lit(2), lit(3)]).toEqual([false, true]);
});

it('a monster that burns at another\'s hand is not struck at each tick of it, and is by a blow as small', () => {
  tell({ t: 'mob', o: 0, m: { id: 70, y: 'zombie', f: { maxHealth: 100 } }, p: [3, 2, 0] } as Message);
  tell({ t: 'holds', id: 70, h: [6000, 0, 0, 0, 0, 0], z: 1, i: 1, f: null } as Message);
  let health = 100, stamps = 0, was = 0;
  const go = (n: number, takes: number, blows = 0) => { for (let i = 0; i < n; i++) {
    packet({}, [{ id: 70, x: 3, y: 2, z: 0, rotation: 0, health: health -= takes, flags: blows * M.blow, windup: 0, stagger: 0, struck: 1020 }]);
    vi.advanceTimersByTime(100); tickWorldClock(performance.now()); play.tick(performance.now());
    const at = mobsQuery.entities.find((e) => e.id === 70)?.lastHit ?? 0;
    if (at !== was) { was = at; stamps += 1; }
  } };
  go(20, 2);
  expect([mobsQuery.entities.find((e) => e.id === 70)?.health, stamps]).toEqual([60, 0]);
  go(1, 2, 1);
  expect(stamps).toBe(1);
});
