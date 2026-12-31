// helpers.ts: the page's helpers. What is worked out off the page, now and then, is worked out by two or three workers that stay: there were fourteen kinds
// of worker, a dozen of them within a new player's first ten seconds, each reading its own copy of the same scripts, all on the cores at once, and each
// holding the page still while it was put away: up to 0.7 s on a small Mac, the longest stops of a first visit.
import HelperWorker from './helper.worker.ts?worker';
import type { JobName } from './helper.worker.ts';
import { WAITS_MS } from './askAgain.ts';
import { sureWorker } from './sureWorker.ts';

/** Whoever asks for something, as a worker of their own would be: they hear every answer to what they asked, until they stop. */
export interface Helper {
  onmessage: ((e: MessageEvent) => void) | null;
  /** It failed, or could not be had for half a minute and more. What nobody listens here for is asked for until it can be. */
  onerror: ((e: { message: string }) => void) | null;
  postMessage(ask: unknown): void;
  terminate(): void;
}
interface Ask { n: number; name: JobName; ask: unknown; of: Helper & { over?: boolean }; /** A helper was lost over it. */ again?: boolean }
interface Hand { worker: Worker; busy: Map<number, Ask>; keeps: boolean; /** It has said something. */ spoke: boolean;
  /** A script never came to it. A browser may hold that against it for as long as it lives, though the line is back: only one made anew asks for it again. */ maimed: boolean }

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
/** The jobs whose script was lost on the way: how often in a row, and whether it is left alone for now, and all that is asked of it with it. */
const lost = new Map<JobName, { times: number; rests: boolean }>();

/** In its turn among those that wait: by rank, then as it was asked. */
function queue(one: Ask) {
  const before = waiting.findIndex((w) => (rank(w.name) - rank(one.name) || w.n - one.n) > 0);
  waiting.splice(before < 0 ? waiting.length : before, 0, one);
}
/** The script of `name` did not come: the line is down. It is asked for again after a while, and who listens for a failure is told when that has been in vain. */
function askLater(name: JobName, message: string) {
  const it = lost.get(name) ?? { times: 0, rests: false };
  if (it.rests) return; // the same loss, told by another hand
  lost.set(name, it);
  const wait = WAITS_MS[it.times++];
  it.rests = true;
  setTimeout(() => { it.rests = false; deal(); }, wait ?? WAITS_MS.at(-1));
  if (wait !== undefined) return;
  const told = waiting.filter((w) => w.name === name && w.of.onerror);
  for (const one of told) { waiting.splice(waiting.indexOf(one), 1); if (!one.of.over) one.of.onerror!({ message }); }
}

/** One that is maimed is given nothing more, but by what it keeps, and goes once its hands are empty. */
function putAway(hand: Hand) {
  if (!hand.maimed || hand.keeps || hand.busy.size) return;
  hands.splice(hands.indexOf(hand), 1);
  hand.worker.terminate();
}

function hire() {
  const hand: Hand = { worker: sureWorker(() => new HelperWorker()), busy: new Map(), keeps: false, spoke: false, maimed: false };
  hand.worker.onmessage = ({ data }: MessageEvent<{ n: number; answer?: unknown; over?: boolean; failed?: string; /** Why its script did not come. */ lost?: string }>) => {
    const one = hand.busy.get(data.n);
    hand.spoke = true;
    if (one && data.lost !== undefined) {
      hand.maimed = true;
      if (KEEPS.includes(one.name)) hand.keeps = false; // it holds nothing: what would have kept it never came
      queue(one); askLater(one.name, data.lost);
    } else if (one) lost.delete(one.name);
    if (data.over) { hand.busy.delete(data.n); putAway(hand); deal(); }
    if (!one || one.of.over || data.lost !== undefined) return;
    if (data.failed !== undefined) one.of.onerror?.({ message: data.failed });
    else if (!data.over) one.of.onmessage?.(new MessageEvent('message', { data: data.answer }));
  };
  hand.worker.onerror = () => {
    hands.splice(hands.indexOf(hand), 1);
    hand.worker.terminate();
    // One that never spoke has been made again for half a minute (sureWorker.ts). What was asked of one that had is done by another, unless it was that which cost it.
    for (const one of hand.busy.values()) {
      if (!(hand.spoke ? one.again : one.of.onerror)) { one.again = hand.spoke; queue(one); } else if (!one.of.over) one.of.onerror?.({ message: 'no helper' });
    }
    deal();
  };
  hands.push(hand);
  return hand;
}
/** Whose turn it is to do a `name`, or null while they have their hands full. */
function handFor(name: JobName): Hand | null {
  const keeps = KEEPS.includes(name), its = keeps ? hands.find((h) => h.keeps) : undefined, whole = hands.filter((h) => !h.maimed);
  let hand = its ?? whole.reduce<Hand | undefined>((a, b) => (a && a.busy.size <= b.busy.size ? a : b), undefined);
  if (!its && (!hand || hand.busy.size) && whole.length < HANDS()) hand = hire();
  if (!hand || hand.busy.size >= HELD) return null;
  hand.keeps ||= keeps;
  return hand;
}
function deal() {
  for (let i = 0; i < waiting.length;) {
    const one = waiting[i]!, { of, n, name, ask } = one, hand = of.over || lost.get(name)?.rests ? null : handFor(name);
    if (!hand && !of.over) { i += 1; continue; }
    waiting.splice(i, 1);
    if (!hand) continue;
    hand.busy.set(n, one);
    hand.worker.postMessage({ n, name, ask });
  }
}

export function helper(name: JobName): Helper {
  const of: Helper & { over?: boolean } = {
    onmessage: null, onerror: null,
    postMessage(ask) {
      queue({ n: ++last, name, ask, of });
      deal();
    },
    terminate() { of.over = true; },
  };
  return of;
}
