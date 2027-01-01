// What two devices of one hero lost or doubled once, and what a browser that was new to the hero did not do.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { useOwnHero, chooseHero } from '../../src/game/heroes.ts';
import { deleteWorld, listWorlds, readLand, readWorld, writeLand, writeWorld, type WorldSave } from '../../src/game/worldSaves.ts';
import { landWorlds, openParcel, packWorlds } from '../../src/game/worldCode.ts';
import { net } from '../../src/net/role.ts';
import { builtIn, openHome, openWho } from '../../src/net/openSelf.ts';
import { arriveWithHero, forgetHero, keepHere, openHere, ownPasskey, stopAgent, syncNow, useKeptHero } from '../../src/net/keptHero.ts';

class Store {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); Object.assign(this, { [k]: v }); } // its keys are its own, as in a page
  removeItem(k: string) { this.m.delete(k); delete (this as Record<string, unknown>)[k]; }
  clear() { this.m.clear(); }
}
let phone: Store, tablet: Store, server: { rev: number; at: number; body: string }, lost: '' | 'answer' | 'load', clock = 0, asked: string[], out = false, mark = 'one';
const on = (d: Store, playing: string | null = null) => { vi.stubGlobal('localStorage', d); useGameStore.setState({ gameStarted: playing !== null, _sessionWorldId: playing }); };
const play = (id: string, level: number) => { const saved_at = new Date(1e12 + (clock += 1000)).toISOString(); writeWorld(id, { name: 'Foxholm', saved_at, is_owner: true }, { version: 1, saved_at, name: 'Foxholm', progression: { level, totalXP: 10 } } as unknown as WorldSave); };
const levelOf = (w: unknown) => (w as { progression: { level: number } }).progression.level;
const levels = () => listWorlds().map((w) => levelOf(readWorld(w.id))).sort((a, b) => a - b);
const kept = async () => (await openParcel(server.body))!.worlds.map((w) => levelOf(w.save)).sort((a, b) => a - b);
const meetAt = async (d: Store, playing: string | null = null) => { on(d, playing); const came = await arriveWithHero(); await syncNow(); return came; };

beforeEach(() => {
  phone = new Store(); tablet = new Store(); server = { rev: 0, at: 0, body: '' }; lost = ''; asked = []; mark = 'one';
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, cookie: '' });
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('navigator', { locks: { request: async (_: string, __: object, what: () => unknown) => what() }, credentials: { get: async () => ({ toJSON: () => ({ id: 'mine' }) }), create: async () => ({ toJSON: () => ({ id: 'mine' }) }) } });
  vi.stubGlobal('PublicKeyCredential', { parseRequestOptionsFromJSON: (o: object) => o, parseCreationOptionsFromJSON: (o: object) => o });
  net.home = null;
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
    const { op, from, body: code } = JSON.parse(body); asked.push(op);
    if (op === 'about' && out) return Response.json({ signedIn: false });
    if (op === 'about') return Response.json({ signedIn: true, mark, rev: server.rev, at: server.at });
    if (op === 'ask') return Response.json({ ask: 'q', options: {} });
    if (op === 'open' || op === 'redeem' || op === 'make') return Response.json({ signedIn: true, mark, rev: server.rev, at: server.at });
    if (op === 'forget') return Response.json({ signedIn: false });
    if (op === 'agent') return Response.json({ error: 'prove' }, { status: 403 }); // as cloud/keep.ts:197 does for a week to a passkey made after a short code (hero.ts:17, 71)
    if (op === 'load') { if (lost === 'load') { lost = ''; throw new DOMException('six seconds were over', 'TimeoutError'); } return Response.json({ save: server.rev ? { ...server } : null }); }
    if (from !== server.rev) return Response.json({ ok: false }, { status: 409 });
    Object.assign(server, { rev: server.rev + 1, at: 1, body: code });
    if (lost === 'answer') { lost = ''; throw new TypeError('the page was put away'); }
    return Response.json({ ok: true, rev: server.rev, at: 1 });
  });
});

describe('a kept hero', () => {
  it('keeps what the first clash put beside when the same world clashes once more', async () => {
    on(phone); play('a', 1);
    await meetAt(phone); await meetAt(tablet);
    // Both play it away from each other: 20 on the tablet, 30 on the phone. Two worlds from then on, on both.
    on(tablet); play('a', 20); await syncNow();
    on(phone); play('a', 30); await syncNow();
    await meetAt(tablet);
    expect(levels()).toEqual([20, 30]);
    // And once more, on the one both now have in common.
    play('a', 31); await syncNow();
    on(phone); play('a', 32); await syncNow();
    await meetAt(tablet);
    expect(levels()).toEqual([20, 31, 32]); // 20 is nobody's older version
    expect(await kept()).toEqual([20, 31, 32]);
  });
  it('is one world still when the phone was put away before the answer came and the tablet went on', async () => {
    on(phone); play('a', 1);
    await meetAt(phone); await meetAt(tablet);
    on(phone, 'a'); play('a', 2);
    lost = 'answer'; await syncNow().catch(() => {}); // it goes as the page is hidden (keptHero.ts keepOn), and the page stands still
    await meetAt(tablet);
    expect(levels()).toEqual([2]);
    play('a', 3); await syncNow();
    await meetAt(phone);
    expect(levels()).toEqual([3]);
    await meetAt(tablet);
    expect(levels()).toEqual([3]);
  });
  it('asks again at the title for what a slow line did not bring as the game opened', async () => {
    on(phone); play('a', 1);
    await meetAt(phone); await meetAt(tablet);
    on(phone); play('a', 2); await syncNow();
    on(tablet);
    lost = 'load'; await arriveWithHero();
    expect(levels()).toEqual([1]);
    asked = [];
    for (let i = 0; i < 5; i++) await syncNow(); // every minute and a half that the title stands there
    expect(asked).not.toEqual([]);
    expect(levels()).toEqual([2]);
  });
  it('wears the hero that came with the worlds, in a browser that forgot everything but its cookie', async () => {
    on(phone); play('a', 1); chooseHero(2);
    await meetAt(phone);
    on(tablet); useOwnHero.setState({ hero: 0 }); // as heroes.ts read it from an empty browser, before the page asked for the worlds
    await arriveWithHero();
    expect(tablet.getItem('crafty.hero')).toBe('2');
    expect(useOwnHero.getState().hero).toBe(2);
  });
  it('brings a hat won there to a device that has worlds of its own', async () => {
    on(phone); play('a', 1); await meetAt(phone); await meetAt(tablet);
    on(phone); phone.setItem('crafty.hats', 'antlers'); play('a', 2); await syncNow();
    on(tablet); tablet.setItem('crafty.hats', 'star'); await arriveWithHero();
    expect(tablet.getItem('crafty.hats')).toBe('star,antlers');
  });
  it('does not tell a second device, whose passkey is younger than a week, that the server is out of reach', async () => {
    on(phone); play('a', 1); await meetAt(phone);
    await stopAgent();
    expect(useKeptHero.getState().problem).not.toBe('offline');
  });
  it('tells the server of the last world that was deleted', async () => {
    on(phone); play('a', 1); await meetAt(phone); await meetAt(tablet);
    on(phone); deleteWorld('a'); await syncNow();
    await meetAt(tablet);
    expect(levels()).toEqual([]);
  });
  it('goes on offering a device that came by a code to be remembered, until it has a passkey of its own', async () => {
    on(phone); play('a', 1); await meetAt(phone);
    on(tablet); useKeptHero.setState({ byCode: false });
    await openHere('ABCDEFGH');
    expect(useKeptHero.getState().byCode).toBe(true);
    useKeptHero.setState({ byCode: false }); // the page opened anew
    await arriveWithHero();
    expect(useKeptHero.getState().byCode).toBe(true);
    await ownPasskey('Fox');
    await arriveWithHero();
    expect(useKeptHero.getState().byCode).toBe(false);
  });
  it('leaves the lands a world has here with the world they were built in', async () => {
    const land = (n: number) => ({ world_data: { blocks: [['1_2_3', n]] }, chests: [], game_state: { worldSeed: 5 }, nightCount: 1 }), stands = () => listWorlds().map((w) => [levelOf(readWorld(w.id)), readLand(w.id, 'moon')]).sort();
    // Played on here and there, from one that a link brought: theirs takes the name, and the one of here goes beside it with its land.
    on(phone); play('a', 3); const link = (await packWorlds(['a']))!;
    on(tablet); await landWorlds(link); play('a', 4); writeLand('a', 'moon', land(7));
    on(phone); play('a', 9); await meetAt(phone); await meetAt(tablet);
    expect(stands()).toEqual([[4, land(7)], [9, null]]);
    // The same world under a name of this device: it goes, and its land stays with the one of the server's name.
    const other = new Store(); on(phone); writeLand('a', 'moon', land(8)); const whole = (await packWorlds(['a']))!;
    on(other); play('a', 1); await landWorlds(whole, { asItWas: true }); deleteWorld('a');
    await meetAt(other);
    expect(stands().filter(([level]) => level === 9)).toEqual([[9, land(8)]]);
  });
  it('unpacks no world only to send it on', async () => {
    on(phone);
    for (const id of ['a', 'b', 'c']) play(id, 1);
    await meetAt(phone);
    play('a', 2);
    const real = JSON.parse; let worlds = 0;
    const spy = vi.spyOn(JSON, 'parse').mockImplementation((text: string, ...rest) => { if (text.startsWith('{') && text.includes('"progression"')) worlds += 1; return real(text, ...rest); });
    await syncNow();
    spy.mockRestore();
    expect(worlds).toBe(1); // the one that was played, to see whether it holds anything
  });
  it('takes a world that cannot be read here for broken, not for deleted', async () => {
    on(phone); play('a', 1); play('b', 1);
    await meetAt(phone); await meetAt(tablet);
    phone.setItem('crafty_world_save_a', '{"version":1,"prog');
    on(phone); play('b', 2); await syncNow(); await syncNow();
    expect(await kept()).toEqual([1, 2]);
    await meetAt(tablet);
    expect(levels()).toEqual([1, 2]);
    await meetAt(phone);
    expect(levels()).toEqual([1, 2]);
  });
  it('lets a deleted world that its player brings back from a file stay', async () => {
    on(phone); play('a', 1); play('b', 1);
    const file = (await packWorlds(['a']))!;
    await meetAt(phone); await meetAt(tablet);
    on(phone); deleteWorld('a'); await syncNow();
    await landWorlds(file, { asItWas: true });
    on(tablet); await arriveWithHero(); play('b', 2); await syncNow();
    await meetAt(phone);
    expect(levels()).toEqual([1, 2]);
    await meetAt(tablet);
    expect(levels()).toEqual([1, 2]);
  });
  it('lets one that was deleted before the answer came stay deleted', async () => {
    on(phone); play('a', 1); play('b', 1);
    await meetAt(phone);
    play('a', 2);
    lost = 'answer'; await syncNow().catch(() => {});
    deleteWorld('a'); await syncNow();
    expect(levels()).toEqual([1]);
    expect(await kept()).toEqual([1]);
  });
  it('is one world still after an evening elsewhere', async () => {
    on(phone); play('a', 1);
    await meetAt(phone); await meetAt(tablet);
    on(phone, 'a'); play('a', 2);
    lost = 'answer'; await syncNow().catch(() => {});
    on(tablet); await arriveWithHero();
    for (let i = 3; i < 130; i++) { play('a', i); await syncNow(); }
    await meetAt(phone);
    expect(levels()).toEqual([129]);
  });
  it('is one player in the open worlds on every device, and leaves a borrowed one its own', async () => {
    on(phone); play('a', 1); const who = openWho();
    await keepHere('x');
    on(tablet); const owner = openWho();
    await meetAt(tablet);
    expect(openWho()).toBe(who);
    out = true; await arriveWithHero(); out = false;
    expect(openWho()).toBe(owner);
    await meetAt(tablet); // nothing new on the server this time
    expect(openWho()).toBe(who);
  });

  it('is not the owner of a borrowed browser, though nothing of the hero was saved yet', async () => {
    on(tablet); const owner = openWho();
    await meetAt(tablet);
    expect(openWho()).not.toBe(owner);
  });

  it('keeps the house in the open worlds that it built before it was kept, or signed out, on the device it is from', async () => {
    on(phone); play('a', 1);
    await keepHere('x');
    out = true; await arriveWithHero(); out = false;
    const who = openWho(); builtIn('open-1', 400);
    await meetAt(phone);
    expect(openWho()).toBe(who);
    // The server hears of it though no world of theirs changed, and a tablet where they were new there meanwhile takes it over.
    await meetAt(tablet);
    expect([openWho(), openHome()?.n]).toEqual([who, 400]);
  });

  it('a house taken down does not come back from another device that remembers it', async () => {
    on(phone); play('a', 1); openWho(); builtIn('open-1', 400); await keepHere('x'); await meetAt(tablet);
    on(phone); builtIn('open-1', 0); builtIn('open-2', 50); await syncNow();
    await meetAt(tablet); await syncNow();
    expect(openHome()?.name).toBe('open-2');
    await meetAt(phone);
    expect(openHome()?.name).toBe('open-2');
    asked = []; await syncNow(); on(tablet); await syncNow();
    expect(asked).toEqual([]);
  });

  it('two children who each make a hero on one tablet are two players there, and one who deletes theirs plays on', async () => {
    on(tablet); play('a', 1); const first = openWho();
    await keepHere('x');
    out = true; await arriveWithHero(); out = false;
    mark = 'two'; server = { rev: 0, at: 0, body: '' };
    await keepHere('y');
    const second = openWho();
    expect(second).not.toBe(first);
    await forgetHero();
    expect(openWho()).toBe(first);
  });

  it('of two houses of one hero on two devices the greater stays', async () => {
    on(phone); play('a', 1); await meetAt(phone); await meetAt(tablet);
    on(phone); const who = openWho(); builtIn('open-1', 400);
    on(tablet); openWho(); play('a', 2); await syncNow();
    await meetAt(phone);
    expect(openWho()).toBe(who);
    await meetAt(tablet);
    expect(openWho()).toBe(who);
  });

  it('says so where there is no room for its notes, and sends nothing over and over', async () => {
    on(phone); play('a', 1); await meetAt(phone);
    play('a', 2);
    vi.stubGlobal('localStorage', Object.assign(Object.create(phone), { setItem: () => { throw new Error('QuotaExceededError'); } }));
    asked = [];
    await expect(syncNow()).rejects.toThrow('room');
    expect(asked).toEqual([]);
  });
});
