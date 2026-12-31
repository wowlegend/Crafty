// helpers.ts: the page's helpers. What is worked out off the page, now and then, is worked out by two or three workers that stay: there were fourteen kinds
// of worker, a dozen of them within a new player's first ten seconds, each reading its own copy of the same scripts, all on the cores at once, and each
// holding the page still while it was put away: up to 0.7 s on a small Mac, the longest stops of a first visit.
import HelperWorker from './helper.worker.ts?worker';
import type { JobName } from './helper.worker.ts';
import { sureWorker } from './sureWorker.ts';

/** Whoever asks for something, as a worker of their own would be: they hear every answer to what they asked, until they stop. */
export interface Helper {
  onmessage: ((e: MessageEvent) => void) | null;
  /** It cannot be had, or it failed. */
  onerror: ((e: { message: string }) => void) | null;
  postMessage(ask: unknown): void;
  terminate(): void;
}
interface Ask { n: number; name: JobName; ask: unknown; of: Helper & { over?: boolean } }
interface Hand { worker: Worker; busy: Map<number, Ask>; keeps: boolean }

/** The land has a worker of its own, and the far land, and the monsters' minds: a phone has six cores. */
const HANDS = () => Math.min(3, Math.max(2, (globalThis.navigator?.hardwareConcurrency ?? 4) - 4));
/** At a hand at once: one it works on, and the next, so that it need not wait for the page. */
const HELD = 2;
/** What is asked for goes in this order: what the first picture waits for, what is missing from it, what nobody sees yet. */
const FIRST: readonly JobName[] = ['place', 'picture', 'texels'], LAST: readonly JobName[] = ['lair', 'halls'];
const rank = (name: JobName) => (FIRST.includes(name) ? 0 : LAST.includes(name) ? 2 : 1);

/** What holds on to something between two asks (the village's models, until it is known where they stand): all of it goes to one hand. */
const KEEPS: readonly JobName[] = ['place'];

const hands: Hand[] = [], waiting: Ask[] = [];
let last = 0;

function hire() {
  const hand: Hand = { worker: sureWorker(() => new HelperWorker()), busy: new Map(), keeps: false };
  hand.worker.onmessage = ({ data }: MessageEvent<{ n: number; answer?: unknown; over?: boolean; failed?: string }>) => {
    const one = hand.busy.get(data.n);
    if (data.over) { hand.busy.delete(data.n); deal(); }
    if (!one || one.of.over) return;
    if (data.failed !== undefined) one.of.onerror?.({ message: data.failed });
    else if (!data.over) one.of.onmessage?.(new MessageEvent('message', { data: data.answer }));
  };
  hand.worker.onerror = () => {
    hands.splice(hands.indexOf(hand), 1);
    hand.worker.terminate();
    for (const { of } of hand.busy.values()) if (!of.over) of.onerror?.({ message: 'no helper' });
    deal();
  };
  hands.push(hand);
  return hand;
}
/** Whose turn it is to do a `name`, or null while they have their hands full. */
function handFor(name: JobName): Hand | null {
  const keeps = KEEPS.includes(name), its = keeps ? hands.find((h) => h.keeps) : undefined;
  let hand = its ?? hands.reduce<Hand | undefined>((a, b) => (a && a.busy.size <= b.busy.size ? a : b), undefined);
  if (!its && (!hand || hand.busy.size) && hands.length < HANDS()) hand = hire();
  if (!hand || hand.busy.size >= HELD) return null;
  hand.keeps ||= keeps;
  return hand;
}
function deal() {
  for (let i = 0; i < waiting.length;) {
    const { of, ...ask } = waiting[i]!, hand = of.over ? null : handFor(ask.name);
    if (!hand && !of.over) { i += 1; continue; }
    waiting.splice(i, 1);
    if (!hand) continue;
    hand.busy.set(ask.n, { of, ...ask });
    hand.worker.postMessage(ask);
  }
}

export function helper(name: JobName): Helper {
  const of: Helper & { over?: boolean } = {
    onmessage: null, onerror: null,
    postMessage(ask) {
      const before = waiting.findIndex((w) => rank(w.name) > rank(name));
      waiting.splice(before < 0 ? waiting.length : before, 0, { n: ++last, name, ask, of });
      deal();
    },
    terminate() { of.over = true; },
  };
  return of;
}
