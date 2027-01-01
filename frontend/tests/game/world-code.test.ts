// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { landWorlds, linkOf, packWorlds, worldsWorthTaking } from '../../src/game/worldCode.ts';
import { deleteWorld, landsOf, listWorlds, readLand, readWorld, writeLand, writeWorld } from '../../src/game/worldSaves.ts';
import { arriveWithWorlds } from '../../src/game/worldArrival.ts';
import { useOwnHero } from '../../src/game/heroes.ts';
import { viewNow } from '../../src/fight/viewPick.ts';
import { keyOf } from '../../src/input/bindings.ts';

/** One browser's storage, with `room` for so many characters, whose keys are its own as in a page. */
function browser(room = 5e6) {
  const used = () => Object.entries(held).reduce((n, [k, v]) => n + k.length + v.length, 0);
  const does = {
    getItem: (k: string) => (Object.hasOwn(held, k) ? held[k] : null), removeItem: (k: string) => { delete held[k]; },
    setItem: (k: string, v: string) => { if (used() - (does.getItem(k)?.length ?? 0) + v.length > room) throw new DOMException('full', 'QuotaExceededError'); held[k] = String(v); },
    all: (): Record<string, string> => ({ ...held }),
  };
  const held = Object.create(does) as Record<string, string>;
  return held as unknown as typeof does;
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

/** A land under a law as its world keeps it, with so many blocks set there. */
const land = (blocks: number, more = {}) => ({ version: 2, world_data: { blocks: Array.from({ length: blocks }, (_, i) => [`${i % 89}_20_${i}`, i % 12]) }, chests: blocks ? [['1_20_2', { inventory: { diamond: 30 }, name: 'Wooden Chest' }]] : [], game_state: { worldSeed: 2199023255557, shrines: { reached: [] }, missions: {} }, nightCount: 3, ...more });
const made = async (parcel: object) => `CRAFTY1.${btoa(String.fromCharCode(...new Uint8Array(await new Response(new Blob([JSON.stringify(parcel)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;

describe('the lands that a hero flew to', () => {
  it('come with their world, under the id it has here, beside another\'s of that id, and go when it is deleted', async () => {
    writeLand('local_1', 'moon', land(40)); writeLand('local_1', 'winter', land(0));
    const code = (await packWorlds(['local_1', 'local_2']))!, sent = readWorld('local_1');
    open(icon);
    put('local_1', 'Mine', 7, '2026-12-01T08:00:00Z'); writeLand('local_1', 'moon', land(5));
    const landed = (await landWorlds(code))!, id = landed.ids[1];
    expect(landed).toEqual({ ids: ['local_2', id], had: 0, full: 0 });
    expect([id === 'local_1', landsOf(id).sort(), landsOf('local_2')]).toEqual([false, ['moon', 'winter'], []]);
    expect([readLand(id, 'moon'), readLand('local_1', 'moon')]).toEqual([land(40), land(5)]);
    expect(readWorld(id), 'the world itself is as it always was: an older page reads no more than that').toEqual({ ...sent, id });
    deleteWorld(id);
    expect(Object.keys(icon.all()).filter((k) => k.startsWith('crafty_land_'))).toEqual(['crafty_land_local_1|moon']);
  });

  it('come later to a world that came without them, and take the place of one where nothing was done, never of one where something was', async () => {
    const before = (await packWorlds(['local_1']))!; // as every code was before the lands went along
    for (const law of ['moon', 'winter', 'caps']) writeLand('local_1', law, land(40));
    const code = (await packWorlds(['local_1']))!;
    open(icon);
    expect(await landWorlds(before)).toEqual({ ids: ['local_1'], had: 0, full: 0 });
    expect(landsOf('local_1')).toEqual([]);
    put('local_1', 'Old', 8, '2026-12-25T10:00:00Z'); writeLand('local_1', 'winter', land(0)); writeLand('local_1', 'caps', land(7));
    expect(await landWorlds(code), 'it is no longer all here already').toEqual({ ids: ['local_1'], had: 0, full: 0 });
    expect([readWorld('local_1')?.progression?.level, readLand('local_1', 'moon'), readLand('local_1', 'winter'), readLand('local_1', 'caps')]).toEqual([8, land(40), land(40), land(7)]);
    expect(await landWorlds(code)).toEqual({ ids: ['local_1'], had: 1, full: 0 });
  });

  it('the same world with other things done in the same land is a world of its own, once', async () => {
    writeLand('local_1', 'moon', land(40));
    const code = (await packWorlds(['local_1']))!;
    open(icon);
    put('local_1', 'Old', 3, '2026-06-02T10:00:00Z'); writeLand('local_1', 'moon', land(7)); // a hero kept on the server brings the world, and no land of it
    for (let i = 0; i < 2; i++) {
      const [id] = (await landWorlds(code, { asItWas: true }))!.ids;
      expect([listWorlds().length, readLand(id, 'moon'), readLand('local_1', 'moon')]).toEqual([2, land(40), land(7)]);
    }
  });

  it('with no room for a land its world comes all the same, what stands here stands, and it is said, until the land has room', async () => {
    writeLand('local_1', 'moon', land(40)); writeLand('local_2', 'moon', land(20000)); writeLand('local_2', 'caps', land(30));
    const link = linkOf((await packWorlds(['local_1', 'local_2']))!, 'https://example.org/'), size = safari.all().crafty_world_save_local_2.length;
    open(icon = browser(size * 1.25 + 700_000));
    put('local_9', 'Else', 1, '2026-12-01T08:00:00Z', 15000); writeLand('local_9', 'moon', land(9000));
    const stood = Object.entries(icon.all()).filter(([k]) => k.includes('local_9'));
    expect(await visit(link)).toEqual({ said: 'menu.landsStay', to: 'local_2' });
    expect([listWorlds().length, landsOf('local_1'), landsOf('local_2')]).toEqual([3, ['moon'], ['caps']]);
    expect(icon.all()).toMatchObject(Object.fromEntries(stood));
    expect(put('local_2', '灯笼谷 🏮', 10, '2026-12-24T10:00:00Z', 36000), 'there is room left to play on').toBe(true);
    expect((await visit(link)).said, 'it was said').toBe(null);
    deleteWorld('local_9');
    expect((await visit(link)).said).toBe('menu.brought');
    expect([readLand('local_2', 'moon'), readWorld('local_2')?.progression?.level]).toEqual([land(20000), 10]);
    expect((await visit(link)).said).toBe(null);
  });

  it('a link that would be too long with them carries the world, and says that they stay', async () => {
    writeLand('local_1', 'moon', land(9000));
    const whole = (await packWorlds(['local_1']))!, short = (await packWorlds(['local_1'], false, whole.length - 1))!;
    expect(short.length).toBeLessThan(5000);
    open(icon);
    expect(await visit(linkOf(short, 'https://example.org/'))).toEqual({ said: 'menu.landsStay', to: 'local_1' });
    expect(await landWorlds(whole, { asItWas: true }), 'the file brings them to the world that is here').toEqual({ ids: ['local_1'], had: 0, full: 0 });
    expect([readLand('local_1', 'moon'), await landWorlds(short)]).toEqual([land(9000), { ids: ['local_1'], had: 1, full: 0 }]);
  });

  it('a made-up one that is no land, or has no name that one can have, is left out', async () => {
    const world = { entry: { id: 'x', saved_at: 'a' }, save: { saved_at: 'a' } }, some = { moon: land(3), winter: { game_state: {} }, caps: null, '../x|y': land(3), MOON: land(3), ['a'.repeat(30)]: land(3) };
    for (const lands of [some, [land(3)], 'moon', { __proto__: null }]) expect(await landWorlds(await made({ worlds: [{ ...world, lands, stay: [1] }] }), { asItWas: true })).toMatchObject({ ids: ['x'], full: 0 });
    expect(landsOf('x')).toEqual(['moon']);
    await landWorlds(await made({ worlds: [{ entry: { id: 'y', saved_at: 'a' }, save: { saved_at: 'a' }, lands: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`l${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`, land(0)])) }] }));
    expect(landsOf('y').length).toBeLessThan(50);
  });
});
