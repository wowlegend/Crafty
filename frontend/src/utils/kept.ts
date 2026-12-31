// kept.ts: what was worked out on an earlier visit, in the browser's own store, so that it is worked out once. A visit to the same
// world made the same far land again, and that took the machine's cores for the first quarter of a minute.
// A thing is kept under all it hangs on: a `version` of what makes it (`madeBy` a script: its address has its content's hash in it) and a name. What
// another version made is thrown away, and of this one's only the last few used stay. Where nothing can be stored everything is made, as ever.

/** Shelves of one kind that stay. */
const MOST = 4;
const STORE = 'kept', USED = 'used';

const asked = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Whoever has had no answer by then does without it: a browser has been known to leave a store shut for good. */
const LATE_MS = 2000;
const late = () => new Promise<null>((ok) => { setTimeout(ok, LATE_MS, null); });
let opened: Promise<IDBDatabase | null> | undefined;
const open = () => (opened ??= (async () => {
  try {
    const r = indexedDB.open('crafty-kept', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    return await asked(r);
  } catch { return null; }
})());
let shut: Promise<null> | undefined;
/** The store, or null where it is shut or has not opened yet: all who ask wait for it together, once, and it is used from when it does open. */
const ready = () => Promise.race([open(), shut ??= late()]);

export interface Shelf {
  /** All that lies on it, by name. */
  all(): Promise<Map<string, unknown>>;
  one(name: string): Promise<unknown>;
  /** Over once they are copied: whoever puts them away may give them on. */
  put(things: Iterable<readonly [name: string, thing: unknown]>): Promise<void>;
  drop(name: string): Promise<void>;
}
const NOTHING: Shelf = { all: async () => new Map(), one: async () => undefined, put: async () => {}, drop: async () => {} };

/** The version of what a script makes, or null where its address does not say what is in it: the dev server's do not. */
export const madeBy = (address: string) => (/-[\w-]{8}\.js$/.test(address) ? address.slice(address.lastIndexOf('/') + 1) : null);

/** `most`: a shelf that has grown past so many things is cleared. */
export function shelf(kind: string, version: string | null, name: string, most = 100): Shelf {
  if (!version) return NOTHING;
  const mine = `${version} ${name}`;
  const within = (which: string) => IDBKeyRange.bound([kind, which], [kind, which, []]);
  /** What `work` answers of the store, or nothing: full, shut or late, all is made again. */
  const at = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => Promise<T> | T): Promise<T | undefined> => {
    try {
      const db = await ready();
      if (db) return await Promise.race([work(db.transaction(STORE, mode, { durability: 'relaxed' }).objectStore(STORE)), late()]) ?? undefined;
    } catch { /* made again */ }
    return undefined;
  };
  const used = () => { void at('readwrite', (s) => { s.put(Date.now(), [USED, kind, mine]); }); };
  return {
    async all() {
      const [keys, things] = await at('readonly', (s) => Promise.all([asked(s.getAllKeys(within(mine))), asked(s.getAll(within(mine)))])) ?? [[], []];
      if (keys.length) used();
      return new Map(keys.map((key, i) => [(key as string[])[2]!, things[i]]));
    },
    async one(key) {
      const found = await at('readonly', (s) => asked(s.get([kind, mine, key])));
      if (found !== undefined) used();
      return found;
    },
    drop: (key) => at('readwrite', (s) => { s.delete([kind, mine, key]); }),
    put: (things) => at('readwrite', (s) => {
      const range = IDBKeyRange.bound([USED, kind], [USED, kind, []]);
      for (const [key, thing] of things) s.put(thing, [kind, mine, key]);
      s.put(Date.now(), [USED, kind, mine]);
      void Promise.all([asked(s.getAllKeys(range)), asked(s.getAll(range)), asked(s.count(within(mine)))]).then(([keys, times, many]) => {
        const lately = keys.map((key, i) => ({ which: (key as string[])[2]!, at: times[i] as number })).sort((a, b) => b.at - a.at);
        for (const { which } of lately.filter(({ which: w }, i) => i >= MOST || !w.startsWith(version) || (w === mine && many > most))) { s.delete(within(which)); s.delete([USED, kind, which]); }
      }).catch(() => {});
    }),
  };
}

/** What `make` makes, or what it made on an earlier visit. */
export async function madeOnce<T>(on: Shelf, name: string, make: () => T): Promise<T> {
  const was = await on.one(name) as T | undefined;
  if (was !== undefined) return was;
  const made = make();
  await on.put([[name, made]]);
  return made;
}

type Numbers = Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>;
const through = (what: BlobPart[], by: GenericTransformStream) => new Response(new Blob(what).stream().pipeThrough(by)).arrayBuffer();
/** Arrays as one packed piece, taken as they stand now. */
export const packed = (arrays: Numbers[]) => through(arrays, new CompressionStream('deflate-raw'));
/** Fills `arrays`, which are of the lengths they were packed with. Whether it could. */
export async function unpacked(from: ArrayBuffer, arrays: Numbers[]) {
  const all = await through([from], new DecompressionStream('deflate-raw'));
  if (all.byteLength !== arrays.reduce((n, a) => n + a.byteLength, 0)) return false;
  let at = 0;
  for (const a of arrays) { new Uint8Array(a.buffer, a.byteOffset, a.byteLength).set(new Uint8Array(all, at, a.byteLength)); at += a.byteLength; }
  return true;
}
