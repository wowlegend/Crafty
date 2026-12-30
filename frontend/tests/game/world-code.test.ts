// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { landWorlds, linkOf, packWorlds, worldsWorthTaking } from '../../src/game/worldCode.ts';
import { deleteWorld, listWorlds, readWorld, writeWorld } from '../../src/game/worldSaves.ts';
import { arriveWithWorlds } from '../../src/game/worldArrival.ts';
import { useOwnHero } from '../../src/game/heroes.ts';
import { viewNow } from '../../src/fight/viewPick.ts';
import { keyOf } from '../../src/input/bindings.ts';

/** One browser's storage, with `room` for so many characters. */
function browser(room = 5e6) {
  const held = new Map<string, string>();
  const used = () => [...held].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    getItem: (k: string) => held.get(k) ?? null, removeItem: (k: string) => { held.delete(k); }, clear: () => held.clear(), key: (i: number) => [...held.keys()][i] ?? null, get length() { return held.size; },
    setItem: (k: string, v: string) => { if (used() - (held.get(k)?.length ?? 0) + v.length > room) throw new DOMException('full', 'QuotaExceededError'); held.set(k, String(v)); },
    all: () => Object.fromEntries(held),
  };
}
const open = (b: ReturnType<typeof browser>) => { (globalThis as { localStorage: unknown }).localStorage = b; };
const save = (level: number, at: string, blocks = 0) => ({ saved_at: at, progression: { level }, inventory: {}, world_data: { blocks: Array.from({ length: blocks }, (_, i) => [`${i % 97}_${i % 31}_${i}`, i % 12]) } }) as unknown as Parameters<typeof writeWorld>[2];
const put = (id: string, name: string, level: number, at: string, blocks = 0) => writeWorld(id, { name, created_at: at, saved_at: at, is_owner: true }, save(level, at, blocks));

let safari: ReturnType<typeof browser>, icon: ReturnType<typeof browser>;
beforeEach(() => { safari = browser(); icon = browser(); open(safari); put('local_1', 'Old', 3, '2026-06-02T10:00:00Z'); put('local_2', '灯笼谷 🏮', 9, '2026-12-23T10:00:00Z', 30000); });

/** The page opened at `link` in this browser, in a tab of its own: what the title is to say, and the world its boot is sent to. */
async function visit(link: string) {
  const tab = browser();
  Object.assign(globalThis, { location: { hash: link.slice(link.indexOf('#')), pathname: '/', search: '' }, history: { replaceState() {} }, window: { sessionStorage: tab } });
  const said = await arriveWithWorlds();
  return { said, to: (JSON.parse(tab.getItem('crafty.boot') ?? 'null') as { world: string } | null)?.world };
}

describe('worlds as a link', () => {
  it('every world arrives as it was, the newest first, and the browser it left is untouched', async () => {
    const before = safari.all(), link = linkOf((await packWorlds(worldsWorthTaking()))!, 'https://example.org/');
    expect(link, 'it goes into an address as it stands').toMatch(/^https:\/\/example\.org\/#CRAFTY1\.[\w-]+$/);
    open(icon);
    expect(await landWorlds(link)).toEqual({ ids: ['local_2', 'local_1'], had: 0, full: 0 });
    expect(listWorlds().map((w) => w.name)).toEqual(['灯笼谷 🏮', 'Old']);
    expect(readWorld('local_2')).toEqual(JSON.parse(before.crafty_world_save_local_2));
    const { crafty_worlds_carried: _, ...after } = safari.all();
    expect(after).toEqual(before);
  });

  it('a mail that broke it into lines, or words round it, cost nothing; a piece of it, or anything else, is no world', async () => {
    const code = (await packWorlds(['local_1']))!;
    open(icon);
    expect((await landWorlds(`Here:\n> ${code.replace(/.{60}/g, '$&\r\n')}\n`))?.ids).toEqual(['local_1']);
    open(browser());
    expect((await landWorlds(`${code} Have fun with it`))?.ids, 'words after it are none of it').toEqual(['local_1']);
    for (const text of ['', 'hello', code.slice(0, -20), 'CRAFTY1.', 'CRAFTY1.AAAA', `CRAFTY1.${btoa('{"worlds":1}')}`]) expect(await landWorlds(text), text.slice(0, 20)).toBe(null);
  });

  const levels = () => listWorlds().map((w) => `${w.name} ${readWorld(w.id)?.progression?.level}`);
  it('a world that is here already is not doubled, however often it comes and however far it has been played since', async () => {
    const code = (await packWorlds(['local_1']))!;
    expect(await landWorlds(code)).toEqual({ ids: ['local_1'], had: 1, full: 0 });
    // Its own page opened again by its own address: the autosave has moved on meanwhile.
    put('local_1', 'Old', 4, '2026-12-24T08:00:00Z');
    expect(await landWorlds(code)).toEqual({ ids: ['local_1'], had: 1, full: 0 });
    // Brought to where another world has its id, it is a world of its own, and stays that one world.
    open(icon);
    put('local_1', 'Mine', 7, '2026-12-01T08:00:00Z');
    const [id] = (await landWorlds(code))!.ids;
    expect(levels()).toEqual(['Old 3', 'Mine 7']);
    put(id, 'Old', 20, '2026-12-24T09:00:00Z');
    for (let i = 0; i < 3; i++) expect(await landWorlds(code)).toEqual({ ids: [id], had: 1, full: 0 });
    expect(levels()).toEqual(['Old 20', 'Mine 7']);
  });

  it('an old copy asked for by hand comes in once beside the world that moved on', async () => {
    const code = (await packWorlds(['local_1']))!;
    put('local_1', 'Old', 4, '2026-12-24T08:00:00Z');
    expect(await landWorlds(code, { asItWas: true })).toMatchObject({ had: 0, full: 0 });
    expect(await landWorlds(code, { asItWas: true })).toMatchObject({ had: 1, full: 0 });
    expect(levels()).toEqual(['Old 3', 'Old 4', '灯笼谷 🏮 9']);
  });

  it('with room for some, the newest go in whole with room left to play them, and the rest are said to be missing', async () => {
    put('local_0', 'Older', 5, '2026-05-02T10:00:00Z', 30000);
    put('local_2', '灯笼谷 🏮', 9, '2026-12-23T10:00:00Z', 30000);
    const code = (await packWorlds(['local_0', 'local_2']))!, size = safari.all().crafty_world_save_local_2.length;
    open(icon = browser(size * 2));
    localStorage.setItem('crafty_world_before_visit', '{"id":"x"}');
    expect(await landWorlds(code)).toMatchObject({ ids: ['local_2'], full: 1 });
    expect(listWorlds().map((w) => w.id), 'no line stands for a world that is not there').toEqual(['local_2']);
    expect(localStorage.getItem('crafty_world_before_visit'), 'what a friend changed can still be put back').not.toBe(null);
    put('local_2', '灯笼谷 🏮', 14, '2026-12-24T10:00:00Z', 33000);
    expect(readWorld('local_2')?.progression?.level, 'it can be saved as it is played').toBe(14);
    expect((await landWorlds(code))?.ids, 'opened again, it is the one that was played').toEqual(['local_2']);
  });

  it('an icon with no room for all of them opens its link at every start: what was deleted there stays deleted, and what did not fit comes once it does', async () => {
    put('local_0', 'Older', 5, '2026-05-02T10:00:00Z', 60000);
    put('local_1', 'Old', 3, '2026-06-02T10:00:00Z', 10000);
    put('local_2', '灯笼谷 🏮', 9, '2026-12-23T10:00:00Z', 10000);
    const link = linkOf((await packWorlds(['local_0', 'local_1', 'local_2']))!, 'https://example.org/'), big = safari.all().crafty_world_save_local_0.length;
    open(browser(big * 1.25 + 150_000)); // the big one, and room to play it, once nothing else is there
    expect(await visit(link)).toEqual({ said: 'menu.noRoom', to: 'local_2' });
    put('local_1', 'Old', 4, '2026-12-24T08:00:00Z', 10000);
    expect(await visit(link), 'the one played last is the one to go on with').toEqual({ said: null, to: undefined });
    deleteWorld('local_2');
    await visit(link);
    expect(levels()).toEqual(['Old 4']);
    deleteWorld('local_1');
    expect(await visit(link)).toMatchObject({ said: 'menu.brought' });
    expect(levels()).toEqual(['Older 5']);
    deleteWorld('local_0');
    expect(await visit(link)).toEqual({ said: null, to: undefined });
    expect(levels()).toEqual([]);
  });

  it('one that comes in late stands behind the world played there since, and before those that were not', async () => {
    put('local_0', 'Big', 5, '2026-12-23T12:00:00Z', 60000);
    const link = linkOf((await packWorlds(['local_0', 'local_1', 'local_2']))!, 'https://example.org/'), big = safari.all().crafty_world_save_local_0.length;
    for (const [playedOn, first] of [[true, 'Old 4'], [false, 'Big 5']] as const) {
      open(browser(big * 1.25 + 150_000));
      put('local_9', 'Else', 1, '2026-12-01T08:00:00Z', 9000); // no room for the big one beside this
      await visit(link);
      if (playedOn) put('local_1', 'Old', 4, '2026-12-24T08:00:00Z');
      deleteWorld('local_9'); deleteWorld('local_2');
      expect(await visit(link)).toEqual({ said: 'menu.brought', to: undefined });
      expect(levels()[0], 'the one the title goes on with').toBe(first);
      expect(levels()).toHaveLength(2);
    }
  });

  it('a made-up world with a name that is no name comes in with none', async () => {
    const bytes = await new Response(new Blob([JSON.stringify({ worlds: [{ entry: { id: 'x', name: { a: 1 }, saved_at: 5 }, save: { saved_at: {} } }] })]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    const got = await landWorlds(`CRAFTY1.${btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`);
    expect(got).toEqual({ ids: ['x'], had: 0, full: 0 });
    expect(listWorlds()[0]).toMatchObject({ id: 'x', name: null });
  });

  it('what the player set and was taught goes along to a browser that has nothing, and never over an answer given there', async () => {
    localStorage.setItem('crafty_onboarded', '1');
    const code = (await packWorlds(['local_1']))!;
    open(icon);
    await landWorlds(code);
    expect(localStorage.getItem('crafty_onboarded')).toBe('1');
    localStorage.setItem('crafty_onboarded', 'mine');
    deleteWorld('local_1');
    put('local_9', 'Here', 1, '2026-12-24T09:00:00Z');
    await landWorlds(code);
    expect(localStorage.getItem('crafty_onboarded')).toBe('mine');
  });

  it('the page the link opened has the hero, the view, the keys and the name for friends that the player picked', async () => {
    for (const [key, v] of [['crafty.hero', '2'], ['crafty-view', 'eyes'], ['crafty-keys', '{"KeyE":"ArrowUp"}'], ['crafty.friendCard', '{"name":[1,2],"colour":3}'], ['crafty_kite_told_glider', '1']]) localStorage.setItem(key, v);
    const link = linkOf((await packWorlds(['local_1']))!, 'https://example.org/');
    open(icon);
    await visit(link);
    expect({ hero: useOwnHero.getState().hero, view: viewNow(), guard: keyOf({ code: 'ArrowUp' }), card: localStorage.getItem('crafty.friendCard'), told: localStorage.getItem('crafty_kite_told_glider') }).toEqual({ hero: 2, view: 'eyes', guard: 'KeyE', card: '{"name":[1,2],"colour":3}', told: '1' });
  });
});
