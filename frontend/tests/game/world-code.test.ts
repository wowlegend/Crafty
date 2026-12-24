// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { landWorlds, linkOf, packWorlds, worldsWorthTaking } from '../../src/game/worldCode.ts';
import { deleteWorld, listWorlds, readWorld, writeWorld } from '../../src/game/worldSaves.ts';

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

describe('worlds as a link', () => {
  it('every world arrives as it was, the newest first, and the browser it left is untouched', async () => {
    const before = safari.all(), link = linkOf((await packWorlds(worldsWorthTaking()))!, 'https://example.org/');
    expect(link, 'it goes into an address as it stands').toMatch(/^https:\/\/example\.org\/#CRAFTY1\.[\w-]+$/);
    open(icon);
    expect(await landWorlds(link)).toEqual({ ids: ['local_2', 'local_1'], had: 0, full: 0 });
    expect(listWorlds().map((w) => w.name)).toEqual(['灯笼谷 🏮', 'Old']);
    expect(readWorld('local_2')).toEqual(JSON.parse(before.crafty_world_save_local_2));
    expect(safari.all()).toEqual(before);
  });

  it('a mail that broke it into lines, or words round it, cost nothing; a piece of it, or anything else, is no world', async () => {
    const code = (await packWorlds(['local_1']))!;
    open(icon);
    expect((await landWorlds(`Here:\n> ${code.replace(/.{60}/g, '$&\r\n')}\n`))?.ids).toEqual(['local_1']);
    for (const text of ['', 'hello', code.slice(0, -20), 'CRAFTY1.', 'CRAFTY1.AAAA', `CRAFTY1.${btoa('{"worlds":1}')}`]) expect(await landWorlds(text), text.slice(0, 20)).toBe(null);
  });

  it('a world that is here already is not doubled, and one that moved on in both places is kept twice', async () => {
    const code = (await packWorlds(['local_1', 'local_2']))!;
    expect(await landWorlds(code)).toEqual({ ids: ['local_2', 'local_1'], had: 2, full: 0 });
    put('local_1', 'Old', 4, '2026-12-24T08:00:00Z');
    const landed = (await landWorlds(code))!;
    expect(landed.had).toBe(1);
    expect(listWorlds()).toHaveLength(3);
    expect(readWorld('local_1')?.progression?.level, 'what was played here since stands').toBe(4);
  });

  it('with room for some, the newest go in whole and the rest are said to be missing', async () => {
    const code = (await packWorlds(['local_1', 'local_2']))!;
    open(icon = browser(safari.all().crafty_world_save_local_2.length + 400));
    const landed = (await landWorlds(code))!;
    expect(landed).toMatchObject({ ids: ['local_2'], full: 1 });
    expect(listWorlds().map((w) => w.id), 'no line stands for a world that is not there').toEqual(['local_2']);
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
});
