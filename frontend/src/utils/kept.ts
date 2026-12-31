// kept.ts: what was worked out on an earlier visit, in the browser's own store, so that it is worked out once. A visit to the same
// world made the same far land again, and that took the machine's cores for the first quarter of a minute.
// A thing is kept under all it hangs on: the script that makes it (`script`: its address has its content's hash in it) and a name. What
// another version made is thrown away, and of this one's only the last few used stay. Where nothing can be stored everything is made, as ever.

/** Shelves of one kind that stay. */
const MOST = 4;
const STORE = 'kept', USED = 'used';

const asked = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opened: Promise<IDBDatabase | null> | undefined;
const open = () => (opened ??= (async () => {
  try {
    const r = indexedDB.open('crafty-kept', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    return await asked(r);
  } catch { return null; }
})());

export interface Shelf {
  /** All that lies on it, by name. */
  all(): Promise<Map<string, unknown>>;
  one(name: string): Promise<unknown>;
  /** Over once they are copied: whoever puts them away may give them on. */
  put(things: Iterable<readonly [name: string, thing: unknown]>): Promise<void>;
}
const NOTHING: Shelf = { all: async () => new Map(), one: async () => undefined, put: async () => {} };

/** Whether an address says what is in it: the dev server's do not. */
const HASHED = /-[\w-]{8}\.js$/;

/** `most`: a shelf that has grown past so many things is cleared. */
export function shelf(kind: string, script: string, name: string, most = 100): Shelf {
  if (!HASHED.test(script)) return NOTHING;
  const version = script.slice(script.lastIndexOf('/') + 1), mine = `${version} ${name}`;
  const within = (which: string) => IDBKeyRange.bound([kind, which], [kind, which, []]);
  const at = async (work: (s: IDBObjectStore) => Promise<void> | void) => {
    const db = await open();
    if (!db) return;
    const t = db.transaction(STORE, 'readwrite', { durability: 'relaxed' });
    try { await work(t.objectStore(STORE)); } catch { /* full, or shut: it is made again next time */ }
  };
  return {
    async all() {
      const found = new Map<string, unknown>();
      await at(async (s) => {
        const [keys, things] = await Promise.all([asked(s.getAllKeys(within(mine))), asked(s.getAll(within(mine)))]);
        keys.forEach((key, i) => found.set((key as string[])[2]!, things[i]));
        if (keys.length) s.put(Date.now(), [USED, kind, mine]);
      });
      return found;
    },
    async one(key) {
      let found: unknown;
      await at(async (s) => { found = await asked(s.get([kind, mine, key])); if (found !== undefined) s.put(Date.now(), [USED, kind, mine]); });
      return found;
    },
    put: (things) => at((s) => {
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
