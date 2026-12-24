// askAhead.ts: the first picture's programs, asked of the card the moment it is open. A browser takes seconds to build them on a first visit, and
// the game knew which it needed only once it had set itself up, one to three seconds after the card was there. The build runs those first seconds by
// itself (scripts/assets/first-programs.mjs) and leaves a list of what they ask, at each quality tier; here it is asked again, and when the
// renderer comes for a program of the list it is handed the one already on its way. What is not on the list, or no longer the same, is built
// as ever.
import { useGameStore } from '../store/useGameStore.tsx';
import { askDevice } from './askDevice.ts';
import { openingTier } from './deviceTier.ts';
import type { Tier } from './tierGovernor.ts';

/** What makes a thing on the card and of what. In a description, a thing that was made before stands as `{ $: Made }`. */
type Value = string | number | boolean | null | Value[] | { [k: string]: Value };
export type Made = [how: string, what: Value];
/** build/first-programs.json, and build/next-programs.json for what comes in after the first picture: programs, and which of them each tier draws
 *  with, in the order to ask for them. */
export interface Programs { programs: Made[]; at: Record<Tier, number[]> }
type Maker = (what: object) => object;

const PARTS = ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout'], PROGRAMS = ['createRenderPipelineAsync', 'createComputePipelineAsync'];
/** In the list, whatever the browser likes its canvas to be. */
export const CANVAS = 'the canvas';

/** From now on, until `over`, `device` makes one of each kind: who asks for what was asked for before gets that, and so does the renderer
 *  what `ahead` asked for. */
export function handOut(device: object, canvas: string) {
  const at = device as Record<string, Maker>, real: Record<string, Maker> = {}, made = new Map<string, object>(), names = new WeakMap<object, number>();
  const told = { asked: 0, taken: 0 };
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
      if (PROGRAMS.includes(how)) (thing as Promise<unknown>).catch(() => made.delete(name)); // the renderer asks for it itself, and says what is wrong
      else names.set(thing, count++);
    }
    return thing;
  };
  const alive = (v: Value): unknown => {
    if (v === CANVAS) return canvas;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(alive);
    if ('$' in v) { const [how, what] = v.$ as unknown as Made; return make(how, alive(what) as object); }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, alive(x)]));
  };
  const own = [...PARTS, ...PROGRAMS], over = () => { for (const how of own) delete at[how]; made.clear(); };
  for (const how of own) {
    real[how] = at[how]!;
    at[how] = (what) => {
      const before = made.size, thing = make(how, what);
      if (made.size === before && PROGRAMS.includes(how)) told.taken += 1;
      return thing;
    };
  }
  const ahead = ([how, what]: Made) => { told.asked += 1; return make(how, alive(what) as object) as Promise<object>; };
  return { ahead, told, over };
}

/** PURE. Which to ask for at once: the tier's own, or while the card's speed is still being measured only those that the tier above draws with too. */
export function sure({ at }: Programs, tier: Tier, measured: boolean) {
  const above = { low: at.med, med: at.high, high: at.high }[tier];
  return measured ? at[tier] : at[tier].filter((i) => above.includes(i));
}

/** How many of what comes after the first picture are built at once: a core is left for the frames (render/stagedDraws.ts COMPILING). */
const AFTER = 2;
/** Milliseconds after which nobody comes for them any more. */
const KEPT = 60_000;

/** As the page opens: the card and the list are on their way since its first line (index.html). */
export async function askAhead() {
  if (!window.__device) return;
  try {
    const device = await window.__device, first = device && await window.__first;
    if (!device || !first) return;
    const { ahead, told, over } = handOut(device, navigator.gpu.getPreferredCanvasFormat()), asked = new Map<number, Promise<unknown>>();
    const ask = (which: number[]) => { for (const i of which) if (!asked.has(i)) asked.set(i, ahead(first.programs[i]!).catch(() => {})); };
    window.__askedAhead = told;
    let open = true;
    setTimeout(() => { open = false; over(); }, KEPT);
    const { tier, measured } = openingTier(), tierNow = () => useGameStore.getState().qualityTier;
    ask(sure(first, tier, measured));
    await askDevice();
    ask(first.at[tierNow()]);
    // The card's answer may still come while the title is up.
    useGameStore.subscribe((now, was) => { if (open && now.qualityTier !== was.qualityTier && !now.worldDrawn) ask(first.at[now.qualityTier]); });
    const next = await fetch('/next-programs.json').then((r) => r.json() as Promise<Programs>), begun = new Set<number>();
    await Promise.all(asked.values());
    const follow = async () => {
      for (let i; open && (i = next.at[tierNow()].find((n) => !begun.has(n))) !== undefined;) { begun.add(i); await ahead(next.programs[i]!).catch(() => {}); }
    };
    for (let k = 0; k < AFTER; k++) void follow();
  } catch { /* they are built when they are needed */ }
}
