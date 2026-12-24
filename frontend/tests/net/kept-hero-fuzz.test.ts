// Two or three devices of one hero, played, put out, cut off and signed in and out at random: once all have met, every world is there as it was last
// played, wherever that was, and none is there twice. N=600 for a long search.
import { expect, it, vi } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { deleteWorld, listWorlds, readWorld, renameWorld, writeWorld, type WorldSave } from '../../src/game/worldSaves.ts';
import { openParcel } from '../../src/game/worldCode.ts';
import { net } from '../../src/net/role.ts';
import { arriveWithHero, lookUp, signOut, syncNow } from '../../src/net/keptHero.ts';

class Store {
  m = new Map<string, string>(); most = 5e7;
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { let n = k.length + v.length; for (const [a, b] of this.m) if (a !== k) n += a.length + b.length; if (n > this.most) throw new Error('QuotaExceededError'); this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let ms = 1.8e12;
vi.spyOn(Date, 'now').mockImplementation(() => (ms += 7)); // no two devices make a world in the same millisecond
async function run(seed: number, opts: { lost: boolean; out: boolean; rename: boolean; small?: boolean }) {
  const r = rng(seed), log: string[] = [];
  const devices = [new Store(), new Store(), new Store()].slice(0, 2 + (seed % 2));
  const playingOn = new Map<Store, string | null>();
  const server = { rev: 0, at: 0, body: '' }, out = new Set<Store>();
  let clock = 0, token = 0, lost: '' | 'answer' | 'way' = '', cur = devices[0]!;
  const parent = new Map<number, number | null>(), children = new Map<number, number>(), deleted = new Set<number>();
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, cookie: '' });
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('navigator', { locks: { request: async (_: string, __: object, what: () => unknown) => what() } });
  net.home = null;
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
    const { op, from, body: code } = JSON.parse(body);
    const about = { signedIn: true, mark: 'one', rev: server.rev, at: server.at };
    if (op === 'out') { out.add(cur); return Response.json({ signedIn: false }); }
    if (op === 'about') return Response.json(out.has(cur) ? { signedIn: false } : about);
    if (out.has(cur)) return Response.json({ error: 'signin' }, { status: 401 });
    if (op === 'load') { if (lost === 'way') { lost = ''; throw new TypeError('lost'); } return Response.json({ save: server.rev ? { ...server } : null }); }
    if (from === server.rev - 1 && server.body === code) return Response.json({ ok: true, rev: server.rev, at: 1 });
    if (from !== server.rev) return Response.json({ ok: false }, { status: 409 });
    if (lost === 'way') { lost = ''; throw new TypeError('lost'); }
    Object.assign(server, { rev: server.rev + 1, at: 1, body: code });
    if (lost === 'answer') { lost = ''; throw new TypeError('lost'); }
    return Response.json({ ok: true, rev: server.rev, at: 1 });
  });
  const on = (d: Store) => { cur = d; vi.stubGlobal('localStorage', d); const p = playingOn.get(d) ?? null; useGameStore.setState({ gameStarted: p !== null, _sessionWorldId: p }); };
  const tok = (id: string) => (readWorld(id) as unknown as { progression: { level: number } } | null)?.progression.level ?? null;
  const play = (id: string) => {
    const was = tok(id), t = ++token, saved_at = new Date(1e12 + (clock += 1000)).toISOString();
    parent.set(t, was); if (was !== null) children.set(was, (children.get(was) ?? 0) + 1);
    const name = listWorlds().find((w) => w.id === id)?.name ?? `World ${id}`;
    writeWorld(id, { name, saved_at, is_owner: true }, { version: 1, saved_at, name, progression: { level: t, totalXP: 10 } } as unknown as WorldSave);
    log.push(`d${devices.indexOf(cur)} play ${id} ${was}->${t}`);
  };
  let n = 0;
  const steps = 14 + Math.floor(r() * 20);
  for (let i = 0; i < steps; i++) {
    const d = devices[Math.floor(r() * devices.length)]!, di = devices.indexOf(d);
    on(d);
    const ids = listWorlds().map((w) => w.id), k = r();
    if (k < 0.12 || !ids.length) { if (playingOn.get(d)) continue; play(`w${n++}`); }
    else if (k < 0.45) {
      let id = playingOn.get(d) ?? null;
      if (!id) { id = ids[Math.floor(r() * ids.length)]!; if (r() < 0.6) { playingOn.set(d, id); on(d); log.push(`d${di} start ${id}`); } }
      play(id);
    } else if (k < 0.5) { if (playingOn.get(d)) { playingOn.set(d, null); on(d); log.push(`d${di} stop`); } }
    else if (k < 0.58) {
      const id = ids[Math.floor(r() * ids.length)]!;
      if (id === playingOn.get(d)) continue;
      const t = tok(id)!; deleted.add(t); deleteWorld(id); log.push(`d${di} delete ${id} ${t}`);
    } else if (k < 0.63 && opts.rename) { const id = ids[Math.floor(r() * ids.length)]!; renameWorld(id, `N${i}`); log.push(`d${di} rename ${id} N${i}`); }
    else if (k < 0.67 && opts.out) {
      if (out.has(d)) { out.delete(d); await lookUp(); log.push(`d${di} in`); } else if (!playingOn.get(d)) { await signOut(); log.push(`d${di} out`); }
    } else if (k < 0.75 && opts.lost) { lost = r() < 0.5 ? 'answer' : 'way'; await syncNow().catch(() => {}); log.push(`d${di} sync lost`); lost = ''; }
    else if (k < 0.88) { await syncNow().catch((e) => log.push(`ERR ${e}`)); log.push(`d${di} sync`); }
    else { if (playingOn.get(d)) { playingOn.set(d, null); on(d); } await arriveWithHero(); log.push(`d${di} arrive`); }
  }
  for (let round = 0; round < 4; round++) for (const d of devices) {
    playingOn.set(d, null); on(d);
    if (out.has(d)) { out.delete(d); await lookUp(); }
    await arriveWithHero(); await syncNow().catch((e) => log.push(`ERR end ${e}`));
  }
  const kept = server.rev ? (await openParcel(server.body))!.worlds.map((w) => ({ id: w.entry.id, t: (w.save as unknown as { progression: { level: number } }).progression.level, name: w.entry.name })) : [];
  const has = new Set(kept.map((w) => w.t));
  const leaf = [...parent.keys()].filter((t) => !children.get(t) && !deleted.has(t));
  const missing = leaf.filter((t) => !has.has(t));
  const doubled = kept.length - new Set(kept.map((w) => `${w.t} ${w.name}`)).size;
  const same = devices.map((d) => { on(d); return listWorlds().map((w) => tok(w.id)).sort().join(); });
  return { missing, doubled, differ: new Set(same).size > 1, log };
}
const N = Number(process.env.N ?? 60);
for (const [name, opts] of Object.entries({ plain: { lost: false, out: false, rename: false }, lost: { lost: true, out: false, rename: false }, out: { lost: false, out: true, rename: false }, all: { lost: true, out: true, rename: true } })) {
  it(`loses no world and doubles none: ${name}`, async () => {
    for (let seed = 1; seed <= N; seed++) {
      const { missing, doubled, differ, log } = await run(seed, opts), how = `seed ${seed}\n${log.join('\n')}`;
      expect(missing, how).toEqual([]);
      expect(doubled, how).toBe(0);
      expect(differ, how).toBe(false);
    }
  }, 60_000);
}
