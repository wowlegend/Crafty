// book.ts: the player's catches, { [id]: { n, best } }: how many of each, and the longest in centimetres. Theirs, saved in the
// progression slice. In the boot chunk, for the load; what the ids mean is the fishing chunk's (fish.ts).
import type { CatchId } from './fish.ts';

/** How many of one kind, and the longest in centimetres. */
export interface Entry { n: number; best: number }
export type Book = Readonly<Partial<Record<CatchId, Entry>>>;

/** The book with one more catch in it, a new object. `first` and `record` say what is new. */
export function writeCatch(book: Book, caught: { id: CatchId; cm?: number }): { book: Book; first: boolean; record: boolean } {
  const was = book?.[caught.id];
  const best = Math.max(was?.best ?? 0, caught.cm ?? 0);
  return {
    book: { ...book, [caught.id]: { n: (was?.n ?? 0) + 1, best } },
    first: !was,
    record: !!was && (caught.cm ?? 0) > was.best,
  };
}

const MOST = 64;
/** A saved book made safe: names, with counts that count. */
export function liveBook(raw: unknown): Book {
  const out: Record<string, Entry> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, r] of Object.entries(raw).slice(0, MOST)) {
    const n = Math.floor(Number(r?.n));
    if (/^[a-z]{2,24}$/.test(id) && n > 0) out[id] = { n: Math.min(n, 1e6), best: Math.min(9999, Math.max(0, Number(r.best) || 0)) };
  }
  return out;
}
