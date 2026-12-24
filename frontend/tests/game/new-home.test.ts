// @vitest-environment node
// The game's old address hands everything a browser kept there to the new one, and nothing is lost on the way.
import { beforeEach, expect, it, vi } from 'vitest';
import { HOME, inLinks, leftBehind, moveHome, nextTrip, titleWay } from '../../src/game/newHome.ts';
import { arriveWithWorlds } from '../../src/game/worldArrival.ts';
import { packWorlds, worldsWorthTaking } from '../../src/game/worldCode.ts';
import { deleteWorld, keepWorldCopy, listWorlds, readWorld, worldCopy, writeWorld } from '../../src/game/worldSaves.ts';

function browser(room = 5e6) {
  const held = new Map<string, string>(), used = () => [...held].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { getItem: (k: string) => held.get(k) ?? null, removeItem: (k: string) => { held.delete(k); }, setItem: (k: string, v: string) => { if (used() - (held.get(k)?.length ?? 0) + v.length > room) throw new DOMException('full', 'QuotaExceededError'); held.set(k, String(v)); }, all: () => Object.fromEntries(held) };
}
const G = globalThis as unknown as { localStorage: unknown; location: unknown; history: unknown; window: { sessionStorage: unknown; __home?: Promise<{ open?: unknown } | null> } };
/** A world as the game saves it, and with what no version knows yet. */
const save = (level: number, at: string, blocks = 0, noise = 0) => ({ saved_at: at, progression: { level }, inventory: {}, landKept: { cut: 'before', noise: Array.from({ length: noise / 8 }, (_, i) => String(Math.imul(i + level, 2654435761) >>> 0).slice(0, 8).padStart(8, '0')).join('') }, world_data: { blocks: Array.from({ length: blocks }, (_, i) => [`${(i * 7919) % 9973}_${i % 31}_${i}`, (i * 31) % 97]) } }) as unknown as Parameters<typeof writeWorld>[2];
const put = (id: string, level: number, at: string, blocks = 0, noise = 0) => writeWorld(id, { name: id, created_at: at, saved_at: at, is_owner: true }, save(level, at, blocks, noise));

let old: ReturnType<typeof browser>, home: ReturnType<typeof browser>;
/** The page at `address`: where it goes next, or null when it is played there, and what its title says. */
async function visit(address: string, open: unknown = { open: true }, byIcon = false, note = '') {
  const url = new URL(address), atHome = url.origin === HOME;
  let to: string | null = null;
  G.localStorage = atHome ? home : old;
  G.location = { hash: url.hash, search: url.search, hostname: url.hostname, pathname: url.pathname, replace: (a: string) => { to = a; } };
  G.history = { replaceState: (_: unknown, __: unknown, a: string) => { shown = a; } };
  G.window = Object.assign(G.window ?? {}, { sessionStorage: browser(), __home: Promise.resolve(open as { open?: unknown } | null) });
  if (note) (G.window.sessionStorage as Storage).setItem('crafty.boot', note);
  let said: string | null = null;
  if (atHome) { const next = nextTrip(); if (url.hash) said = await arriveWithWorlds(); to = next; } else if (await moveHome(byIcon) === 'tooBig') said = 'too big';
  return { to: to as string | null, said };
}
let shown = '';
/** All the pages from here on, until one is played. */
async function follow(address: string) { const all = []; for (let at: string | null = address, n = 0; at && n < 20; n++) { const r = await visit(at); all.push({ at, said: r.said }); at = r.to; } return all; }

beforeEach(() => {
  old = browser(); home = browser(); G.localStorage = old;
  put('local_1', 3, '2026-06-02T10:00:00Z'); put('local_2', 9, '2026-12-23T10:00:00Z', 3000);
  old.setItem('crafty_settings', '{"volume":0.3}'); old.setItem('crafty.hero', 'spellblade');
});

it('the worlds arrive whole, with what this version does not know, and the old address keeps them all', async () => {
  const before = old.all(), trips = await follow('https://crafty-game.vercel.app/?lang=zh');
  expect(trips.map((t) => t.said)).toEqual([null, 'menu.moved']);
  expect(shown, 'nothing of it stays in the address').toBe('/?lang=zh');
  expect(listWorlds().map((w) => w.id)).toEqual(['local_2', 'local_1']);
  for (const id of ['local_1', 'local_2']) expect(readWorld(id)).toEqual(JSON.parse(before[`crafty_world_save_${id}`]));
  expect([home.getItem('crafty_settings'), home.getItem('crafty.hero')]).toEqual(['{"volume":0.3}', 'spellblade']);
  const { crafty_worlds_carried: _, crafty_moved: taken, ...after } = old.all();
  expect(after).toEqual(before);
  expect(taken).toBe('1');
});

it('what is at the new address already stays as it is, and the world played last goes on', async () => {
  G.localStorage = home;
  put('local_2', 12, '2026-12-24T20:00:00Z'); home.setItem('crafty_settings', '{"volume":1}');
  await follow('https://crafty-game.vercel.app/');
  const [first, ...rest] = listWorlds();
  expect([first.id, readWorld('local_2')?.progression?.level]).toEqual(['local_2', 12]);
  expect(rest.map((w) => readWorld(w.id)?.progression?.level)).toEqual([9, 3]);
  expect([home.getItem('crafty_settings'), home.getItem('crafty.hero')]).toEqual(['{"volume":1}', 'spellblade']);
});

it('opened again it brings nothing twice, not what was played on since, and not what was deleted since', async () => {
  await follow('https://crafty-game.vercel.app/');
  put('local_2', 10, '2026-12-25T10:00:00Z'); deleteWorld('local_1');
  expect((await follow('https://crafty-game.vercel.app/')).at(-1)?.said).toBe(null);
  G.localStorage = old; put('local_3', 2, '2026-12-25T11:00:00Z'); // played there once more, with `?stay`
  await follow('https://crafty-game.vercel.app/');
  expect(listWorlds().map((w) => [w.id, readWorld(w.id)?.progression?.level])).toEqual([['local_3', 2], ['local_2', 10]]);
});

it('more than one link holds goes in several trips, and a world too long for any keeps the player where they are', async () => {
  for (let i = 3; i < 8; i++) expect(put(`local_${i}`, i, `2026-07-0${i}T10:00:00Z`, 0, 700_000)).toBe(true);
  const links = (await inLinks(worldsWorthTaking()))!;
  expect(links.length).toBeGreaterThan(1);
  expect((await follow('https://crafty-sand.vercel.app/')).filter((t) => t.at.startsWith(HOME)).length).toBe(links.length);
  expect(listWorlds().map((w) => w.id).sort()).toEqual(['local_1', 'local_2', 'local_3', 'local_4', 'local_5', 'local_6', 'local_7']);
  G.localStorage = old;
  expect(await inLinks(worldsWorthTaking(), 1000)).toBe(null);
  old = browser();
  G.localStorage = old;
  put('local_1', 3, '2026-06-02T10:00:00Z', 0, 2_200_000);
  expect(await visit('https://crafty-game.vercel.app/?move'), 'and says so').toEqual({ to: null, said: 'too big' });
});

it('on a line that carries nothing, who has been there waits six seconds for it before the game is played here', async () => {
  vi.useFakeTimers();
  try {
    old.setItem('crafty_moved', '1');
    const silent = (ms: number) => new Promise((go) => { setTimeout(go, ms, null); });
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', () => silent(6000).then(() => { throw new Error('timeout'); }));
    let played = false;
    void visit('https://crafty-game.vercel.app/', silent(3000)).then(({ to }) => { played = to === null; });
    await vi.advanceTimersByTimeAsync(5900);
    expect(played).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(played).toBe(true);
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('nobody is sent on before the new address is open, or when it does not answer; an invitation and the icon stay', async () => {
  const at = 'https://crafty-game.vercel.app/';
  for (const said of [{ open: false }, null, { open: 'yes' }]) expect((await visit(at, said)).to).toBe(null);
  for (const q of ['?join=CDFHJK', '?stay', '?open']) expect((await visit(at + q)).to).toBe(null);
  expect((await visit(at, { open: true }, true)).to).toBe(null);
  expect((await visit(`${at}?move`, { open: false })).to).toMatch(/^https:\/\/crafty\.neondrop\.gg\/\?moved=1\.1\.0#CRAFTY1\./);
  expect((await visit('https://crafty-game-abc.vercel.app/')).to, 'a try-out of a version is not the old address').toBe(null);
  expect((await visit(`${at}?move`, null, true)).to, 'by its own way on the title the icon goes too').toMatch(/moved=1/);
  expect((await visit(at, { open: true }, false, '{"world":"local_1"}')).to, 'on the way to another world here').toBe(null);
  old = browser();
  expect((await visit(at)).to, 'with nothing to take').toBe(`${HOME}/`);
});

it('the way back for more leads to the old addresses only', () => {
  for (const q of ['?moved=1.2.7', '?moved=1.2.evil', '?moved=2.2.0', '?moved=x', '']) expect(nextTrip(q)).toBe(null);
  expect(nextTrip('?lang=zh&moved=1.2.0')).toBe('https://crafty-game.vercel.app/?lang=zh&move=2');
});

it('what does not fit is said, each time, with the way back to it, until it fits', async () => {
  home = browser(480_000); G.localStorage = home; put('local_9', 5, '2026-12-24T10:00:00Z', 0, 150_000);
  G.localStorage = old; put('local_3', 30, '2026-12-24T09:00:00Z', 0, 200_000);
  for (const day of [1, 2]) {
    expect((await follow('https://crafty-game.vercel.app/')).at(-1)?.said, `day ${day}`).toBe(null);
    expect(listWorlds().map((w) => w.id)).toEqual(['local_9', 'local_2', 'local_1']);
    expect(await titleWay()).toEqual({ say: 'menu.leftBehind', to: 'crafty-game.vercel.app', href: 'https://crafty-game.vercel.app/?stay' });
  }
  deleteWorld('local_9');
  expect((await follow('https://crafty-game.vercel.app/')).at(-1)?.said).toBe('menu.moved');
  expect([listWorlds().map((w) => w.id).sort(), leftBehind(), await titleWay()]).toEqual([['local_1', 'local_2', 'local_3'], null, null]);
});

it('a world played on at the old address, day after day, is one world at the new one, until it is played there too', async () => {
  for (let day = 10; day < 18; day++) { G.localStorage = old; put('local_2', day, `2026-12-${day + 14}T10:00:00Z`); await follow('https://crafty-game.vercel.app/'); }
  expect(listWorlds().map((w) => [w.id, readWorld(w.id)?.progression?.level])).toEqual([['local_2', 17], ['local_1', 3]]);
  put('local_2', 20, '2027-01-02T10:00:00Z');
  await packWorlds(worldsWorthTaking()); // as the page about the home screen icon does
  G.localStorage = old; put('local_2', 18, '2027-01-03T10:00:00Z'); await follow('https://crafty-game.vercel.app/');
  expect(listWorlds().map((w) => readWorld(w.id)?.progression?.level).sort()).toEqual([18, 20, 3]);
});

it('who played at the new address is told of it where the old one opens all the same', async () => {
  const at = 'https://crafty-game.vercel.app/';
  await visit(at, { open: false });
  expect(await titleWay()).toBe(null);
  await visit(at, { open: true }, true);
  expect(await titleWay()).toEqual({ say: 'menu.move', to: 'crafty.neondrop.gg', href: '/?move' });
  await follow(at);
  await visit(at, { open: false });
  expect((await titleWay())?.say).toBe('menu.goHome');
});

it('settings come along where there is no world, and a world as it was before a visit comes with that world', async () => {
  G.localStorage = old; keepWorldCopy({ id: 'local_1', at: '2026-06-01T10:00:00Z', world_data: { blocks: [] } } as unknown as Parameters<typeof keepWorldCopy>[0]);
  await follow('https://crafty-game.vercel.app/');
  expect(worldCopy()).toEqual({ id: 'local_1', at: '2026-06-01T10:00:00Z', world_data: { blocks: [] } });
  old = browser(); home = browser(); old.setItem('crafty_settings', '{"volume":0.3}');
  await follow('https://crafty-game.vercel.app/');
  expect(home.getItem('crafty_settings')).toBe('{"volume":0.3}');
});
