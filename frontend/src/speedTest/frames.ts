// frames.ts: every frame of the page, timed from outside the game. The page's requestAnimationFrame is wrapped before the
// game asks for its first frame, so whatever runs in a frame is counted, and the page can be held still between two frames,
// or the game stepped on by hand with nobody watching (card.ts).
//
// Two clocks. The test reads the browser's own. The game reads one that jumps ahead by the frames it was stepped through by
// hand, so that each of those is a sixtieth of a second to it and its clock never runs back.
import type { RootState } from '@react-three/fiber';

/** One picture: how long it stood on the screen, what the page's frame callbacks took for it, and what the browser then took
 *  to style, lay out and hand over the page round it. Milliseconds. */
export interface Frame { gap: number; script: number; page: number }

interface Tick extends Frame { at: number; from: number; drew: boolean }

export const FRAME_MS = 1000 / 60;

/** PURE. Ticks into pictures: a picture stands until the next is drawn, through whatever ticks the game drew nothing on. */
export function pictures(ticks: readonly Pick<Tick, 'gap' | 'script' | 'page' | 'drew'>[]): Frame[] {
  const out: Frame[] = [];
  for (const { drew, gap, script, page } of ticks) {
    const last = out.at(-1);
    if (drew) out.push({ gap, script, page });
    else if (last) { last.gap += gap; last.script += script; }
  }
  return out;
}

export type Frames = ReturnType<typeof watchFrames>;

export function watchFrames(page: Window & typeof globalThis = window) {
  const ask = page.requestAnimationFrame.bind(page), cancel = page.cancelAnimationFrame.bind(page);
  /** The browser's own clock. */
  const clock = page.performance.now.bind(page.performance);
  let ahead = 0, still: number | null = null; // the game's clock: so far ahead of the browser's, or standing here
  page.performance.now = () => still ?? clock() + ahead;

  let held: [number, FrameRequestCallback][] | null = null, heldIds = 0;
  const renamed = new Map<number, number>(); // what was held goes on under a new number, and may be cancelled by its old one
  let open: Tick | null = null, drew = false;
  let ticks: Tick[] | null = null;

  // Handled once the frame has been laid out and handed over.
  const after = new MessageChannel();
  after.port1.onmessage = () => { if (open) open.page = Math.max(0, clock() - open.from - open.script); };

  const begin = (at: number) => {
    if (open) {
      open.drew = drew;
      if (ticks) ticks.push({ ...open, gap: at - open.at });
    }
    open = { at, from: clock(), gap: 0, script: 0, page: 0, drew: false };
    drew = false;
    if (ticks) after.port2.postMessage(0);
  };
  page.requestAnimationFrame = (cb) => {
    if (held) { held.push([--heldIds, cb]); return heldIds; }
    const id = ask((at) => {
      if (held) { held.push([id, cb]); return; }
      if (at !== open?.at) begin(at);
      const from = clock();
      try { cb(at + ahead); } finally { open!.script += clock() - from; }
    });
    return id;
  };
  page.cancelAnimationFrame = (id) => { if (held) held = held.filter(([k]) => k !== id); cancel(renamed.get(id) ?? id); };

  const hold = () => { held ??= []; open = null; };
  const go = () => { const waiting = held; held = null; renamed.clear(); for (const [id, cb] of waiting ?? []) renamed.set(id, page.requestAnimationFrame(cb)); };

  return {
    clock,
    hold, go,
    /** Has the game say when it draws. Call once, when its scene is there. */
    follow(root: RootState, store: Parameters<RootState['internal']['subscribe']>[2]) {
      return root.internal.subscribe({ current: () => { drew = true; } }, 0, store);
    },
    /** From now on, every picture is written down, until `stop` gives them back. */
    start() { ticks = []; open = null; },
    /** How many so far. */
    seen: () => ticks?.filter((t) => t.drew).length ?? 0,
    stop(): Frame[] { const got = ticks ?? []; ticks = null; return pictures(got); },
    /** How long apart the browser's own frames come with nothing drawn on them, over `ms`: the game is held meanwhile. */
    async beat(ms: number): Promise<number | null> {
      const all: number[] = [];
      let on = true, last: number | null = null;
      const turn = (at: number) => { if (last !== null) all.push(at - last); last = at; if (on) ask(turn); };
      hold();
      try { ask(turn); await new Promise((done) => { page.setTimeout(done, ms); }); } finally { on = false; go(); }
      return all.length > 10 ? all.toSorted((a, b) => a - b)[all.length >> 2] : null; // a busy moment holds frames up and never hurries one
    },
    /** Steps the held game on by `n` frames at once, each a sixtieth of a second to it. Milliseconds of script a frame. */
    step(n: number, advance: (at: number) => void) {
      const from = clock();
      still = from + ahead;
      try { for (let i = 0; i < n; i++) { still += FRAME_MS; advance(still); } } finally {
        ahead = Math.max(ahead, still - clock());
        still = null;
      }
      return (clock() - from) / n;
    },
  };
}
