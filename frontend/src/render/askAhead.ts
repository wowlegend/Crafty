// askAhead.ts: the first picture's programs, asked of the card the moment it is open. A browser takes seconds to build them on a first visit, and
// the game knew which it needed only once it had set itself up, one to three seconds after the card was there. The build runs those first seconds by
// itself (scripts/assets/first-programs.mjs) and leaves a list of what they ask, at each quality tier; here it is asked again, and when the
// renderer comes for a program of the list it is handed the one already on its way. What is not on the list, or no longer the same, is built
// as ever.
import { useGameStore } from '../store/useGameStore.tsx';
import { askDevice } from './askDevice.ts';
import { forCard } from './halfNumbers.ts';
import { livingDevice } from './pageDevice.ts';
import { SMALL } from './small.ts';
import type { Tier } from './tierGovernor.ts';
import { afterTheBars, atRest } from '../utils/turns.ts';

/** What makes a thing on the card and of what. In a description, a thing that was made before stands as `{ $: Made }`. */
type Value = string | number | boolean | null | Value[] | { [k: string]: Value };
export type Made = [how: string, what: Value];
/** build/first-programs.bin, and build/next-programs.bin for what comes in after the first picture: programs, and which of them each tier draws
 *  with, in the order to ask for them: on a touch screen, and as `med mouse` and `high mouse` on a laptop (small.ts). A shader's text stands in them as runs of `lines`, [first, how many, ...]. */
export interface Programs { programs: Made[]; lines: string[]; at: Record<Tier, number[]> & Partial<Record<`${Tier} mouse`, number[]>>; /** So many of them, the first, a player misses in the picture. */ soon: number }
type Maker = (what: object) => object;

const PARTS = ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout'], PROGRAMS = ['createRenderPipelineAsync', 'createComputePipelineAsync'];
/** Asked for this way the card does nothing else until the program is built: three's smaller steps of a picture, and what draws into a new target. */
const ON_THE_SPOT = 'createRenderPipeline';
/** In the list, whatever the browser likes its canvas to be. */
export const CANVAS = 'the canvas';

const textOf = (runs: number[], lines: string[]) => {
  const out: string[] = [];
  for (let i = 0; i < runs.length; i += 2) for (let k = 0; k < runs[i + 1]!; k++) out.push(lines[runs[i]! + k]!);
  return out.join('\n');
};

/** From now on, until `over`, `device` makes one of each kind: who asks for what was asked for before gets that, and so does the renderer
 *  what `ahead` asked for. */
export function handOut(device: object, canvas: string) {
  const at = device as Record<string, Maker>, real: Record<string, Maker> = {}, made = new Map<string, object>(), built = new Map<string, object>(), names = new WeakMap<object, number>();
  const told = { asked: 0, taken: 0 }, half = !!(device as Partial<GPUDevice>).features?.has('shader-f16');
  let count = 0;
  const key = (v: unknown): string => {
    if (!v || typeof v !== 'object') return JSON.stringify(v) ?? '';
    if (names.has(v)) return `#${names.get(v)}`;
    if (/^\[object GPU/.test(Object.prototype.toString.call(v))) { names.set(v, count++); return key(v); } // made before this began
    if (Array.isArray(v)) return `[${v.map(key).join()}]`;
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => k !== 'label' && o[k] !== undefined).sort().map((k) => `${k}:${key(o[k])}`).join()}}`;
  };
  /** The thing by that description: the one there is, or a new one, whoever asks. */
  const make = (how: string, what: object) => {
    const name = how + key(what);
    let thing = made.get(name);
    if (!thing) {
      made.set(name, thing = real[how]!.call(device, what));
      if (PROGRAMS.includes(how)) (thing as Promise<object>).then((program) => { built.set(name, program); }, () => made.delete(name)); // the renderer asks for it itself, and says what is wrong
      else names.set(thing, count++);
    }
    return thing;
  };
  const alive = (v: Value, lines: string[]): unknown => {
    if (v === CANVAS) return canvas;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => alive(x, lines));
    if ('$' in v) { const [how, what] = v.$ as unknown as Made; return make(how, alive(what, lines) as object); }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'code' ? forCard(textOf(x as number[], lines), half) : alive(x, lines)]));
  };
  const own = [...PARTS, ...PROGRAMS, ON_THE_SPOT], over = () => { Object.assign(at, real); made.clear(); built.clear(); }; // put back, not taken away: an iPhone's Safari once found no such function on its card after that
  for (const how of own) {
    real[how] = at[how]!;
    at[how] = how === ON_THE_SPOT ? (what) => {
      const there = built.get(PROGRAMS[0] + key(what));
      if (there) told.taken += 1;
      return there ?? real[how]!.call(device, what);
    } : (what) => {
      const before = made.size, thing = make(how, what);
      if (made.size === before && PROGRAMS.includes(how)) told.taken += 1;
      return thing;
    };
  }
  const ahead = ({ programs, lines }: Programs, i: number) => {
    const [how, what] = programs[i]!;
    told.asked += 1;
    return make(how, alive(what, lines) as object) as Promise<object>;
  };
  return { ahead, told, over };
}

/** PURE. Which of the list this player's game asks for. A list the build could not write is empty: the other kind's serves for most of it. */
export function listFor(at: Programs['at'], tier: Tier, small: boolean): number[] {
  const mouse = at[`${tier} mouse`] ?? [];
  return !small && mouse.length || !at[tier].length ? mouse : at[tier];
}

/** How many of what comes after the first picture are built at once, beside what the frames ask for themselves (render/stagedDraws.ts COMPILING): two cores
 *  are left for the film that plays meanwhile. */
const AFTER = Math.max(2, Math.min(6, (globalThis.navigator?.hardwareConcurrency ?? 4) - 2));
/** Milliseconds after which nobody comes for them any more. */
const KEPT = 60_000;

/** As the page opens: the card and the list are on their way since its first line (index.html). Where the card is lost before the renderer came for it,
 *  its programs went with it, and all is asked `again`, once, of the one that takes its place. */
export async function askAhead(again = true) {
  try {
    const device = await livingDevice(), first = device && await window.__first;
    if (!device || !first) return;
    const { ahead, told, over } = handOut(device, navigator.gpu.getPreferredCanvasFormat()), asked = new Map<number, Promise<unknown>>();
    let open = true, still = () => {};
    const off = new AbortController(), end = () => { open = false; off.abort(); still(); over(); };
    void device.lost.then(() => { end(); if (again) void askAhead(false); });
    const ask = (which: number[]) => { for (const i of which) if (!asked.has(i)) asked.set(i, ahead(first, i).catch(() => {})); };
    window.__askedAhead = told;
    const tierNow = () => useGameStore.getState().qualityTier;
    await askDevice(); // on a first visit the card is being timed, and is not to be kept busy meanwhile: its answer is kept for a month
    if (!open) return;
    ask(listFor(first.at, tierNow(), SMALL));
    // It may still answer while the title is up.
    still = useGameStore.subscribe((now, was) => { if (now.qualityTier !== was.qualityTier && !now.worldDrawn) ask(listFor(first.at, now.qualityTier, SMALL)); });
    setTimeout(end, KEPT);
    const next = await window.__programs!('next'), begun = new Set<number>();
    let calm: Promise<void> | undefined;
    if (!next) return;
    await Promise.all(asked.values());
    const follow = async (_: unknown, k: number) => {
      for (let i; open && (i = listFor(next.at, tierNow(), SMALL).find((n) => !begun.has(n))) !== undefined;) {
        if (i >= next.soon) { // a fight's sparks come one at a time, once the people are there and nothing in sight wants the cores
          if (k > 0) return;
          await (calm ??= atRest(off.signal));
          if (!open) return;
        }
        begun.add(i);
        await afterTheBars();
        if (!open) return;
        await ahead(next, i).catch(() => {});
      }
    };
    Array.from({ length: AFTER }).forEach(follow);
  } catch { /* they are built when they are needed */ }
}
