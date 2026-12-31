// Stand-ins for what Cloudflare gives an object: its storage (over node:sqlite), its sockets, its namespaces. The classes run on them are the real ones.
import { DatabaseSync } from 'node:sqlite';

/** Rows a question looks at, as SQLite plans it: every table it goes through from end to end, one inside another multiplied. */
function scanned(db, query, values) {
  let plan;
  try { plan = db.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...values); } catch { return 0; }
  const under = new Map(), of = (id) => {
    let n = 1;
    if (/CORRELATED/.test(plan.find((p) => p.id === id)?.detail ?? '')) n = Math.max(1, ...plan.filter((p) => p.parent === plan.find((q) => q.id === id).parent && /^SCAN/.test(p.detail)).map(size));
    const up = plan.find((p) => p.id === id)?.parent;
    return up ? n * of(up) : n;
  };
  const size = ({ detail }) => { const t = /^SCAN (\w+)/.exec(detail)?.[1]; if (!t) return 0; if (!under.has(t)) { try { under.set(t, db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n); } catch { under.set(t, 0); } } return under.get(t); };
  return plan.reduce((n, p) => n + size(p) * of(p.id), 0);
}

/** The alarms that are set: nothing is awake for one, though each is a timer here. */
export const bells = new Set();
/** One object's storage. What it costs goes on `bill`. */
export class Storage {
  constructor(bill) {
    this.db = new DatabaseSync(':memory:');
    this.bill = bill;
    this.alarmAt = null;
    this.map = new Map();
    const db = this.db, storage = this;
    this.sql = {
      exec(query, ...values) {
        if (!values.length && query.split(';').filter((s) => s.trim()).length > 1) { db.exec(query); return { toArray: () => [], rowsWritten: 0, rowsRead: 0 }; }
        const before = db.prepare('SELECT total_changes() AS n').get().n;
        const looked = scanned(db, query, values);
        const rows = db.prepare(query).all(...values.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v))).map((r) => ({ ...r }));
        const wrote = db.prepare('SELECT total_changes() AS n').get().n - before;
        storage.bill.rows += wrote;
        const read = Math.max(looked, rows.length);
        storage.bill.reads += read;
        return { toArray: () => rows, one: () => { if (rows.length !== 1) throw new Error(`one(): ${rows.length} rows`); return rows[0]; }, rowsWritten: wrote, rowsRead: read };
      },
    };
    this.kv = {
      get: (k) => { this.bill.reads += 1; return (this.map.has(k) ? structuredClone(this.map.get(k)) : undefined); },
      put: (k, v) => { this.bill.rows += 1; this.map.set(k, structuredClone(v)); },
      delete: (k) => { this.bill.rows += 1; return this.map.delete(k); },
      list: () => [...this.map].map(([k, v]) => [k, structuredClone(v)])[Symbol.iterator](),
    };
  }
  async getAlarm() { return this.alarmAt; }
  async setAlarm(at) { this.bill.rows += 1; this.alarmAt = Number(at); this.ring(); }
  async deleteAlarm() { this.alarmAt = null; this.hush(); }
  hush() { clearTimeout(this.bell); bells.delete(this); }
  /** Cloudflare calls the object at that time, however far away it is. */
  ring() {
    this.hush();
    if (this.alarmAt === null) return;
    bells.add(this);
    this.bell = setTimeout(() => {
      bells.delete(this);
      if (this.alarmAt === null) return;
      if (this.alarmAt > Date.now()) { this.ring(); return; }
      this.alarmAt = null;
      this.bill.requests += 1;
      void this.owner?.alarm?.();
    }, Math.min(2 ** 31 - 1, Math.max(0, this.alarmAt - Date.now())));
    this.bell?.unref?.();
  }
  async deleteAll() { this.map.clear(); this.alarmAt = null; this.hush(); for (const { name } of this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()) this.db.exec(`DROP TABLE "${name}"`); }
  transactionSync(fn) { this.db.exec('BEGIN'); try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
}

export class Ctx {
  constructor(bill) { this.storage = new Storage(bill); this.bill = bill; this.waits = []; this.sockets = []; }
  waitUntil(p) { this.waits.push(p); }
  acceptWebSocket(ws) { ws.owner = this; this.sockets = this.sockets.filter((s) => s.open); this.sockets.push(ws); }
  getWebSockets() { return this.sockets; }
  /** The end of the object, at once: its lines are cut, and who asks for it next finds a new one. */
  abort() { for (const ws of this.sockets) ws.close(); this.storage.hush(); this.gone?.(); }
}

/** One end the object holds; the other end is the test's. */
export class Socket {
  sent = []; bytes = 0; open = true; readyState = 1;
  send(data) { if (!this.open) throw new Error('closed'); this.sent.push(data); this.bytes += typeof data === 'string' ? data.length : data.byteLength; }
  close(why) { if (!this.open) return; this.open = false; this.readyState = 3; this.why = why; }
  serializeAttachment(v) { this.kept = structuredClone(v); }
  deserializeAttachment() { return this.kept ?? null; }
}
globalThis.WebSocketPair = class { constructor() { const ws = new Socket(); this[0] = ws; this[1] = ws; } };
const Real = globalThis.Response;
globalThis.Response = class extends Real {
  constructor(body, init = {}) { super(body, init.status === 101 ? { ...init, status: 200 } : init); if (init.status === 101) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = init.webSocket; } }
  static json(body, init) { return new Response(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json', ...init?.headers } }); }
};

/** A namespace of `Class`: one object a name, as Cloudflare has it. Each call of an object's is a request. */
export function namespace(Class, env, bill) {
  const objects = new Map();
  return {
    objects,
    idFromName: (name) => name,
    get(name) {
      let o = objects.get(name);
      if (!o) { const ctx = new Ctx(bill); o = new Class(ctx, env); o.ctx ??= ctx; ctx.storage.owner = o; ctx.gone = () => objects.delete(name); objects.set(name, o); }
      return new Proxy(o, { get: (_, k) => (typeof o[k] === 'function' ? (...a) => { bill.requests += 1; return bill.latency ? new Promise((d) => setTimeout(d, bill.latency)).then(() => o[k](...a)) : (async () => o[k](...a))(); } : o[k]) });
    },
  };
}
