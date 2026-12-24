// Two devices and the server they meet at, each with a storage of its own, played by the code that ships.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';
import { deleteWorld, listWorlds, readWorld, renameWorld, writeWorld, type WorldSave } from '../game/worldSaves.ts';
import { openParcel } from '../game/worldCode.ts';
import { net } from './role.ts';
import { arriveWithHero, bringOlder, lookUp, signOut, syncNow, useKeptHero } from './keptHero.ts';

/** A browser's storage, which holds so many characters. */
class Store {
  #m = new Map<string, string>();
  most = 5e6;
  get length() { return this.#m.size; }
  key(i: number) { return [...this.#m.keys()][i] ?? null; }
  getItem(k: string) { return this.#m.get(k) ?? null; }
  setItem(k: string, v: string) {
    let n = k.length + v.length;
    for (const [a, b] of this.#m) if (a !== k) n += a.length + b.length;
    if (n > this.most) throw new Error('QuotaExceededError');
    this.#m.set(k, v);
  }
  removeItem(k: string) { this.#m.delete(k); }
  clear() { this.#m.clear(); }
}
let lost: boolean, out: Set<Store>;
let phone: Store, tablet: Store, server: { rev: number; at: number; body: string; mark: string }, sent: number, clock = 0;
const on = (d: Store, playing: string | null = null) => { vi.stubGlobal('localStorage', d); useGameStore.setState({ gameStarted: playing !== null, _sessionWorldId: playing }); };
const when = () => new Date(1e12 + (clock += 1000)).toISOString();
/** Played on, or new. `more` makes it heavy. */
const play = (id: string, level = 1, more = 0) => { const saved_at = when(); writeWorld(id, { name: `World ${id}`, saved_at, is_owner: true }, { version: 1, saved_at, progression: { level, totalXP: 10 }, note: 'x'.repeat(more) } as unknown as WorldSave); };
const levels = () => listWorlds().map((w) => (readWorld(w.id) as unknown as { progression: { level: number } }).progression.level).sort((a, b) => a - b);
const kept = async () => (await openParcel(server.body))!.worlds.map((w) => (w.save as unknown as { progression: { level: number } }).progression.level).sort((a, b) => a - b);

beforeEach(async () => {
  phone = new Store();
  tablet = new Store();
  server = { rev: 0, at: 0, body: '', mark: 'one' };
  sent = 0;
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, cookie: '' });
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('navigator', { locks: { request: async (_: string, __: object, what: (lock: object) => unknown) => what({ name: 'a lock' }) } });
  out = new Set();
  lost = false;
  net.home = null;
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
    const { op, from, body: code } = JSON.parse(body) as { op: string; from: number; body: string }, about = { signedIn: true, mark: server.mark, rev: server.rev, at: server.at };
    if (op === 'out') out.add(localStorage as unknown as Store);
    if (op === 'about') return Response.json(out.has(localStorage as unknown as Store) ? { signedIn: false } : about);
    if (op === 'load') return Response.json({ save: server.rev ? { rev: server.rev, at: server.at, body: server.body } : null });
    if (op === 'out') return Response.json({ signedIn: false });
    if (from !== server.rev) return Response.json({ ok: false }, { status: 409 });
    Object.assign(server, { rev: server.rev + 1, at: 1, body: code });
    sent += 1;
    if (lost) { lost = false; throw new TypeError('the answer was lost'); }
    return Response.json({ ok: true, rev: server.rev, at: 1 });
  });
});
/** Open here and signed in; what was new came, and what is new goes. */
const meetAt = async (d: Store, playing: string | null = null) => { on(d, playing); await arriveWithHero(); await syncNow(); };

describe('a hero on two devices', () => {
  it('has the same worlds on both, and nothing goes twice', async () => {
    on(phone); play('a', 3); play('b', 5);
    await meetAt(phone);
    await meetAt(tablet);
    expect(levels()).toEqual([3, 5]);
    expect(listWorlds().map((w) => w.id)).toEqual(['b', 'a']); // the last played first
    play('a', 4);
    await meetAt(tablet);
    await meetAt(phone);
    expect(levels()).toEqual([4, 5]);
    expect(sent).toBe(2);
  });
  it('takes a new name along', async () => {
    on(phone); play('a');
    await meetAt(phone); await meetAt(tablet);
    renameWorld('a', 'Foxholm');
    await meetAt(tablet); await meetAt(phone);
    expect(listWorlds().map((w) => w.name)).toEqual(['Foxholm']);
  });
  it('that is played on in one world on both for an hour is there once more on each, not once a minute', async () => {
    on(phone); play('a', 1);
    await meetAt(phone); await meetAt(tablet);
    for (let i = 0; i < 20; i++) {
      on(phone, 'a'); play('a', 100 + i); await syncNow();
      on(tablet, 'a'); play('a', 200 + i); await syncNow();
    }
    await meetAt(phone);
    expect(levels().length).toBeLessThan(5);
    expect(levels()).toEqual(expect.arrayContaining([119, 219]));
  });
  it('stays deleted where it was deleted, unless it was played on elsewhere', async () => {
    on(phone); play('a', 1); play('b', 2); play('c', 3);
    await meetAt(phone); await meetAt(tablet);
    on(phone); deleteWorld('a'); deleteWorld('b'); await syncNow();
    on(tablet); play('b', 9); play('c', 4);
    await meetAt(tablet);
    expect(levels()).toEqual([4, 9]);
    await meetAt(phone);
    expect(levels()).toEqual([4, 9]);
  });
  it('loses nothing on a device with no room for it all', async () => {
    on(phone); play('a', 1, 1e6); play('b', 2, 1e6); play('c', 3, 10);
    await meetAt(phone);
    tablet.most = 1.6e6;
    await meetAt(tablet);
    expect(levels()).toEqual([2, 3]);
    expect(useKeptHero.getState().short).toBe('here');
    play('c', 4, 10);
    await syncNow();
    expect(await kept()).toEqual([1, 2, 4]);
    await meetAt(phone);
    expect(levels()).toEqual([1, 2, 4]);
  });
  it('is not written over by a world that could not come in', async () => {
    on(phone); play('a', 1, 10);
    await meetAt(phone); await meetAt(tablet);
    on(phone); play('a', 2, 1e6); await syncNow();
    tablet.most = 1e5;
    await meetAt(tablet).catch(() => {});
    play('n', 7);
    await syncNow().catch(() => {});
    expect(await kept()).toEqual([2]);
    expect(levels()).toEqual([1, 7]);
  });
  it('is found again by a browser that forgot everything but its cookie', async () => {
    on(phone); play('a', 3);
    await meetAt(phone);
    on(tablet);
    expect(await lookUp()).toEqual(['a']);
    expect(levels()).toEqual([3]);
  });
  it('is not mixed up with another hero, whose worlds come beside', async () => {
    on(phone); play('a', 3);
    await meetAt(phone);
    const one = { ...server };
    Object.assign(server, { rev: 0, body: '', mark: 'two' });
    on(tablet); play('t', 8);
    await meetAt(tablet);
    Object.assign(server, one);
    await meetAt(tablet);
    expect(levels()).toEqual([3, 8]);
    expect(await kept()).toEqual([3, 8]);
  });
  it('keeps what was played on elsewhere when the copy beside it was deleted, or played, there', async () => {
    for (const then of [(c: string) => deleteWorld(c), (c: string) => play(c, 55)]) {
      phone.clear(); tablet.clear();
      Object.assign(server, { rev: 0, body: '' });
      on(phone); play('a', 1);
      await meetAt(phone); await meetAt(tablet);
      on(phone); play('a', 2); await syncNow();
      on(tablet); play('a', 3); await syncNow();
      await meetAt(phone);
      const copy = listWorlds().find((w) => w.id !== 'a')!.id;
      then(copy); play('a', 77); await syncNow();
      on(tablet); play('a', 88); await syncNow();
      expect(await kept()).toEqual(expect.arrayContaining([77, 88]));
    }
  });
  const inAgain = async (d: Store) => { out.delete(d); on(d); await lookUp(); await syncNow(); };
  it('goes on where it was after a sign-out, and what is old here never goes over what is new', async () => {
    on(phone); play('a', 1);
    await meetAt(phone); await meetAt(tablet);
    await signOut();
    on(phone); play('a', 50); await syncNow();
    await inAgain(tablet);
    expect([levels(), await kept()]).toEqual([[50], [50]]);
    for (let i = 0; i < 8; i++) { await signOut(); play('a', 60 + i); await inAgain(tablet); }
    expect([levels(), await kept()]).toEqual([[67], [67]]);
  });
  it('puts the later one first where nothing is known of either, and the other beside it', async () => {
    on(tablet); play('a', 1);
    on(phone); play('a', 50);
    await meetAt(phone); await meetAt(tablet);
    expect((readWorld('a') as unknown as { progression: { level: number } }).progression.level).toBe(50);
    expect(await kept()).toEqual([1, 50]);
  });
  it('stays deleted for a device that was signed out meanwhile, and what a sister tidied away is not deleted for him', async () => {
    on(phone); play('a', 1); play('b', 2);
    await meetAt(phone); await meetAt(tablet);
    await signOut();
    on(phone); play('a', 3); await syncNow(); deleteWorld('a'); play('b', 4); await syncNow();
    await inAgain(tablet);
    expect([levels(), await kept()]).toEqual([[4], [4]]);
    await signOut();
    deleteWorld('b');
    await inAgain(tablet);
    expect([levels(), await kept()]).toEqual([[4], [4]]);
  });
  it('leaves the world at home alone while its player visits a friend', async () => {
    on(phone); play('a', 1); play('b', 1);
    await meetAt(phone); await meetAt(tablet);
    on(phone); play('a', 5); await syncNow(); deleteWorld('b'); await syncNow();
    on(tablet); useGameStore.setState({ gameStarted: true, _sessionWorldId: null });
    net.home = () => 'a';
    play('n', 9); await syncNow();
    expect((readWorld('a') as unknown as { progression: { level: number } }).progression.level).toBe(1);
    expect(levels()).toEqual([1, 5, 9]);
  });
  it('knows its own save when the answer to it was lost', async () => {
    on(phone); play('a', 1);
    await meetAt(phone);
    play('a', 2);
    lost = true;
    await syncNow().catch(() => {});
    play('a', 3);
    await syncNow();
    expect([levels(), await kept()]).toEqual([[3], [3]]);
  });
  it('brings in what did not fit once there is room', async () => {
    on(phone); play('a', 1, 1e6); play('b', 2, 1e6);
    await meetAt(phone);
    tablet.most = 1.6e6;
    await meetAt(tablet);
    deleteWorld('b');
    await syncNow();
    await meetAt(tablet);
    expect([levels(), await kept()]).toEqual([[1], [1]]);
  });
  it('takes a new name from one device and what was played from the other', async () => {
    for (const [renames, plays] of [[phone, tablet], [tablet, phone]]) {
      phone.clear(); tablet.clear();
      Object.assign(server, { rev: 0, body: '' });
      on(phone); play('a', 1);
      await meetAt(phone); await meetAt(tablet);
      on(renames); renameWorld('a', 'Fox'); await syncNow();
      on(plays); play('a', 2); await syncNow();
      await meetAt(renames); await meetAt(plays);
      expect(listWorlds().map((w) => w.name)).toEqual(['Fox']);
      expect(levels()).toEqual([2]);
    }
  });
  it('waits for a save it cannot read rather than write over it', async () => {
    on(phone); play('a', 3);
    await meetAt(phone);
    server.body = 'CRAFTY1.broken';
    server.rev += 1;
    play('a', 4);
    await expect(syncNow()).rejects.toThrow();
    expect(server.body).toBe('CRAFTY1.broken');
  });
  it('comes back from an older save beside what is here', async () => {
    on(phone); play('a', 3);
    await meetAt(phone);
    const old = { ...server };
    play('a', 1);
    Object.assign(server, old);
    expect((await bringOlder('hour'))?.length).toBe(1);
    expect(levels()).toEqual([1, 3]);
  });
  it('signs out with what was played last sent, and the worlds stay', async () => {
    on(phone); play('a', 3);
    await meetAt(phone);
    play('a', 6);
    await signOut();
    expect(await kept()).toEqual([6]);
    expect(levels()).toEqual([6]);
    expect(useKeptHero.getState().state).toBe('out');
  });
});
