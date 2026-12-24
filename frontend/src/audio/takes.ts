// takes.ts: the takes of one recorded sound. Unpacked, the two recorded banks are 57 MB, and a phone ends a page that holds too
// much; as they came they are 2.4. So a sound has at most its first take out until it is heard, all of them while it goes on
// being heard, and is put away again once nobody has heard it for a while.

export interface Takes {
  takes: AudioBuffer[];
  last?: number | undefined;
  /** Called at each play. Answers the unpacking it set off or found under way, or null when there is none. */
  heard?: () => Promise<unknown> | null;
}
const UNHEARD_MS = 60_000;

/** Those that are all out, and what looks whether each has been unheard too long. */
const out = new Set<(now: number) => void>();

/** `count` takes that `unpack` makes, or null for one that will not decode. `ready`: the first is out from now on, for a sound that may not be late even once. Null when none of a ready sound's decode. */
export async function packedTakes(count: number, unpack: (i: number) => Promise<AudioBuffer | null>, ready: boolean): Promise<Takes | null> {
  let kept: AudioBuffer | null = null, from = 0, at = 0, whole = false, under: Promise<void> | null = null;
  if (ready) {
    while (!kept && from < count) kept = await unpack(from++);
    if (!kept) return null;
  }
  const put = () => (kept ? [kept] : []);
  const putAway = (now: number) => {
    if (now - at < UNHEARD_MS) return;
    out.delete(putAway);
    whole = false; it.takes = put(); it.last = undefined;
  };
  const it: Takes = {
    takes: put(),
    heard() {
      at = performance.now();
      for (const look of out) look(at);
      if (whole) return null;
      return (under ??= Promise.all(Array.from({ length: count - from }, (_, i) => unpack(from + i))).then((more) => {
        it.takes = put().concat(more.filter((b) => b !== null));
        whole = true; under = null; out.add(putAway);
      }));
    },
  };
  return it;
}

/** The take to play: never the one before it, because the ear catches a repeat before anything else. Null when none is out. */
export function nextTake(t: Takes, random: () => number): AudioBuffer | null {
  const n = t.takes.length;
  if (!n) return null;
  const i = n < 2 || t.last === undefined ? Math.floor(random() * n) : (t.last + 1 + Math.floor(random() * (n - 1))) % n;
  t.last = i;
  return t.takes[i] ?? null;
}
