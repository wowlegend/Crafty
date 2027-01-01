// card.ts: how long the graphics chip works on one frame, and on which part of it. No browser says it: Safari has no clock on
// the chip. So a frame is written with nothing sent, then sent, and the time runs from there until the browser says that
// the chip is done; the same with twelve more behind it, and what the second lot took more is what those twelve cost, the
// trip there and back left out. scripts/perf/card.mjs times the Mac runner's card the same way.
//
// It is the chip at its fastest. In play it slows itself down when it has time over, so a frame takes it longer there.
import type { RootState } from '@react-three/fiber';
import type { Object3D } from 'three';
import type { Frames } from './frames.ts';

interface Gpu { _nodes: { nodeFrame: { update(): void } }; backend: { device: GPUDevice } }

/** The parts of the picture, by the names their objects go by in the scene, or by the pass that draws them. What stands in a named one counts with
 *  it. `rest` is whatever no other part has, named here or not: these are the ones known to belong nowhere else, and tests/pictures says so
 *  when the game draws something new that nobody put in a part. */
export const PARTS = {
  shadows: null,
  light: ['ambient', 'air', 'shafts', 'glow'],
  clouds: ['clouds'],
  land: /^(land$|far-(land|range|plain|crown|dust)|isleback$|mouth-rock|cave-|ore-|tracks$)/,
  grass: /^(grass-|sward$|cover)/,
  trees: /^(forest|palms$|trees|tree-|far-trees|felled-)/,
  water: /^(water|field water$|depths|torrent|icefall|standing-wave|far-falls|isleback-water|gyre|hot-springs$|ship-wake$)/,
  buildings: /^(field walls$|village(?!-(child|cat|hen)$)|hearth-|landmark-|far-builds|mission-|small-|lord-stones|ship$|dock$|chests|pale-lantern$)/,
  creatures: /^(mob$|crowd |village-(child|cat|hen)$|birds$|herds$|stag-of-light$|shoals$|pods$|lord-(gear|vision)|fight-hero|friend-body|sworn-body|beast|storm-hound|dragon|worn-dragon|tidewyrm|ghost-whale|the-wanderer)/,
  rest: /^(sky$|in-the-air$|mist-sea$|rainbow$|lookout-kite$|aimed-block$|wonders$|flashes$|fireflies-of-the-wood$)/,
} as const satisfies Record<string, null | readonly string[] | RegExp>;
export type Part = keyof typeof PARTS;

const middle = (list: readonly number[]) => list.toSorted((a, b) => a - b)[list.length >> 1];

/** Takes a part off the picture; gives back what puts it on again. A layer nobody draws, since the game writes `visible` itself. It leans on
 *  nothing outside itself: scripts/perf/play-perf.mjs hands it to a page as it stands. */
export function without(scene: Object3D, part: Part | 'all', parts: typeof PARTS = PARTS): () => void {
  const undo: (() => void)[] = [];
  const hide = (o: Object3D) => { if (o.isLight) return; const { mask } = o.layers; o.layers.mask = 0; undo.push(() => { o.layers.mask = mask; }); };
  const how = part === 'all' ? null : parts[part], drawn = (o: Object3D) => o.isMesh || ['isPoints', 'isLine', 'isSprite'].some((k) => k in o);
  if (part === 'all') scene.traverse((o) => { if (drawn(o)) hide(o); });
  else if (part === 'rest') {
    const others = Object.entries(parts).flatMap(([k, by]) => (k !== part && by instanceof RegExp ? [by] : []));
    const look = (o: Object3D) => { if (others.some((by) => by.test(o.name))) return; if (drawn(o)) hide(o); for (const c of o.children) look(c); };
    look(scene);
  } else if (how === null) {
    scene.traverse((o) => {
      const { shadow } = o as Object3D & { shadow?: object };
      const was = shadow && Object.getOwnPropertyDescriptor(shadow, 'needsUpdate'); // a cascade has one and is no light of three's
      if (!shadow || !was) return;
      Object.defineProperty(shadow, 'needsUpdate', { configurable: true, get: () => false, set: () => {} });
      undo.push(() => { Object.defineProperty(shadow, 'needsUpdate', was); });
    });
  } else if (how instanceof RegExp) scene.traverse((o) => { if (how.test(o.name)) o.traverse(hide); });
  else {
    // The passes that go by a name are left out where they are drawn (render/nodePostFx.tsx, render/skyDriver.ts).
    const off = (window.__craftyPasses ??= new Set<string>()) as Set<string>;
    for (const pass of how) { off.add(pass); undo.push(() => { off.delete(pass); }); }
  }
  return () => { for (const f of undo.toReversed()) f(); }; // one named part may stand inside another, and was hidden twice
}

export type Card = NonNullable<ReturnType<typeof openCard>>;
/** The lowest and the highest a number came out at. */
export type Range = readonly [lo: number, hi: number];
export interface Whole { card: number | null; range: Range | null; /** The game's code for one frame, at its quickest. */ code: number }

/** PURE. What one frame costs, from how long one took and how long one with `round` more behind it did, each asked several
 *  times. Whatever else the chip was at only ever adds, so the quickest of each is the truest. Null while the single frame
 *  was held up every time: then one looks as dear as thirteen, which says nothing about a frame, least of all that it is free. */
export function perFrame(few: readonly number[], many: readonly number[], round: number): { card: number; range: Range } | null {
  const one = Math.min(...few), each = many.map((m) => (m - one) / round), card = Math.min(...each);
  return card > 0 ? { card, range: [card, Math.max(...each)] } : null;
}

/** Shadows are drawn by turns that come round every twelve frames (render/shadowSchedule.ts), so a frame is timed as one of twelve. */
const ROUND = 12;
/** What the game asks of the queue while its frames are held back: it hears at once that the chip is done, as it would by the next frame. */
const doneAtOnce = (() => ({ then: (done: () => void) => { done(); } })) as unknown as GPUQueue['onSubmittedWorkDone'];

/** Longer than any frame a player would put up with, thirteen times over. */
const NO_ANSWER_MS = 45_000;

/** The chip that draws `root`. `left` ends the
 *  asking. */
export function openCard(root: RootState, frames: Frames, left: AbortSignal) {
  const gl = root.gl as unknown as Gpu;
  // Asked for each time: a lost device is a new one after (render/graphicsBack.ts).
  const device = () => gl.backend.device;
  let most = 0;
  const done = () => new Promise<void>((yes, no) => {
    const { queue, lost } = device(), off = () => no(left.reason), late = setTimeout(() => no(new Error('the graphics chip never answered')), NO_ANSWER_MS);
    if (left.aborted) off();
    left.addEventListener('abort', off, { once: true });
    lost.then(() => no(new Error('the graphics were lost')));
    queue.onSubmittedWorkDone().then(() => yes(), no).finally(() => { clearTimeout(late); left.removeEventListener('abort', off); });
  });
  /** `n` frames written, then sent and waited for. */
  const lot = async (n: number) => {
    const { queue } = device(), sent: GPUCommandBuffer[] = [], bin: (() => void)[] = [];
    const { submit, onSubmittedWorkDone } = queue; // render/uniformArena.ts has put its own submit there
    // What the game throws away between two frames is still in the ones not sent yet.
    const keep = [GPUBuffer.prototype, GPUTexture.prototype].map((of: { destroy(): void }) => {
      const { destroy } = of;
      of.destroy = function (this: object) { bin.push(() => { destroy.call(this); }); };
      return () => { of.destroy = destroy; };
    });
    queue.submit = (list) => { sent.push(...list); };
    queue.onSubmittedWorkDone = doneAtOnce;
    let script: number;
    try { script = frames.step(n, (at) => { gl._nodes.nodeFrame.update(); root.advance(at); }); } finally {
      queue.submit = submit;
      queue.onSubmittedWorkDone = onSubmittedWorkDone;
      for (const back of keep) back();
    }
    if (sent.length < n) throw new Error('no frame was written');
    most = Math.max(most, Math.round(sent.length / n));
    const from = frames.clock();
    submit.call(queue, sent);
    for (const away of bin) away();
    await done();
    return { card: frames.clock() - from, script };
  };
  /** How many frames are timed together: twelve, or half where so many batches would come near the thousand Safari holds. */
  const together = () => (most * (ROUND + 1) > 700 ? ROUND / 2 : ROUND);
  const breathe = () => new Promise((then) => { setTimeout(then, 20); });
  /** The game held still while the chip is asked. */
  const alone = async <T>(ask: () => Promise<T>) => { frames.hold(); try { await done(); return await ask(); } finally { frames.go(); } };

  return {
    /** The most batches of work one frame was sent as. Safari gives a page a thousand at once. */
    sends: () => most,
    /** One frame where the player stands and looks: what it keeps the chip and the code busy for, ms. */
    frame: (rounds = 4): Promise<Whole> => alone(async () => {
      const few: number[] = [], many: number[] = [], script: number[] = [];
      await lot(1);
      const round = together();
      let told: ReturnType<typeof perFrame> = null;
      for (let i = 0; i < rounds || (!told && i < rounds * 4); i++) {
        // Three, since a chip that has rested takes its first frame slowly, and the short lot alone would pay for it.
        for (let one = 0; one < 3; one++) few.push((await lot(1)).card);
        const more = await lot(1 + round);
        many.push(more.card); script.push(more.script);
        told = perFrame(few, many, round);
        await breathe();
      }
      return { card: told?.card ?? null, range: told?.range ?? null, code: Math.min(...script) };
    }),
    /** What a frame gains without each part, dearest first, what is left of it with nothing in the world drawn, and between
     *  what the same whole frame came out at each time: a part that costs less than that differs is a guess. */
    parts: (rounds = 3) => alone(async () => {
      const trips: number[] = [], whole: number[] = [], costs: { part: Part | 'finish'; ms: number }[] = [];
      for (let i = 0; i < 5; i++) { const from = frames.clock(); device().queue.submit([device().createCommandEncoder().finish()]); await done(); trips.push(frames.clock() - from); }
      await lot(1);
      const trip = middle(trips), round = together(), a = (ms: number) => Math.max(0, ms - trip) / round;
      for (const part of [...Object.keys(PARTS) as Part[], 'all' as const]) {
        const on: number[] = [], off: number[] = [];
        for (let i = 0; i < rounds; i++) {
          on.push((await lot(round)).card);
          const put = without(root.scene, part);
          try { off.push((await lot(round)).card); } finally { put(); }
          await breathe();
        }
        whole.push(a(Math.min(...on)));
        costs.push(part === 'all' ? { part: 'finish', ms: a(Math.min(...off)) } : { part, ms: (Math.min(...on) - Math.min(...off)) / round });
      }
      return { parts: costs.toSorted((x, y) => y.ms - x.ms), whole: [Math.min(...whole), Math.max(...whole)] as Range };
    }),
  };
}
