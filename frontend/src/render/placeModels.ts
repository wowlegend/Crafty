// placeModels.ts: the painted models of places, asked of the worker that reads them (render/place.job.ts).
import type * as THREE from 'three';
import { helper, type Helper } from '../utils/helpers.ts';
import { askAgain, untilItComes } from '../utils/askAgain.ts';
import { turn } from '../utils/turns.ts';
import { takeAhead } from './fetchAhead.ts';
import { receive, type Place, type Sent } from './placeFile.ts';
import type { Ask, Laid } from './placeWork.ts';
import type { Thing } from './villageGeometry.ts';

export type { Place } from './placeFile.ts';

type Made = Awaited<ReturnType<typeof import('./placeWork.ts')['work']>>;
/** An ask without its number. */
type Bare<T> = T extends unknown ? Omit<T, 'id'> : never;
const asked = new Map<number, { ask: Ask; go: (made: Made) => void; no: (error: Error) => void }>();
let worker: Helper | null | undefined, last = 0;

/** Where there is no worker, or it broke, the page does what was asked of it, in the order it was asked. */
function doHere(id: number) {
  const one = asked.get(id);
  if (one) void untilItComes(() => import('./placeWork.ts')).then(({ work }) => work(one.ask)).then(one.go, one.no).finally(() => asked.delete(id));
}
function theWorker() {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined') return worker = null;
  worker = helper('place');
  worker.onmessage = ({ data }: MessageEvent<{ id: number; made?: Made; error?: string }>) => {
    const one = asked.get(data.id);
    asked.delete(data.id);
    if (data.error) one?.no(new Error(data.error)); else one?.go(data.made!);
  };
  worker.onerror = () => { worker?.terminate(); worker = null; for (const id of asked.keys()) doHere(id); };
  return worker;
}
const askFor = (ask: Bare<Ask>) => new Promise<Made>((go, no) => {
  const id = ++last, whole = { ...ask, id } as Ask, w = theWorker();
  asked.set(id, { ask: whole, go, no });
  if (w) w.postMessage(whole); else doHere(id);
});

/** The file at `url`, asked for again when it is lost on the way. */
const fileAt = async (url: string) => (await takeAhead(url)) ?? askAgain(async () => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return r.arrayBuffer();
});

/** One model's meshes by name (render/placeFile.ts). */
export async function loadPlace(url: string): Promise<Place> {
  const made = await askFor({ type: 'place', file: await fileAt(url) }) as Partial<Record<string, Sent>>;
  await turn(); // its corners go to the card with the frame that first has it
  return Object.fromEntries(Object.entries(made).map(([name, g]) => [name, receive(g!)]));
}

const sentThings = (things: readonly Thing[]) => things.map(({ kind, matrix }) => ({ kind, at: matrix.toArray() }));
/** The village's trodden ways on the land as `ground` has it. On the page they stopped a picture for a sixth of a second. */
export async function laidWays(things: readonly Thing[], ground: (x: number, z: number) => number, top: number) {
  const at = await askFor({ type: 'waysAt' }) as Float32Array;
  const heights = Float32Array.from({ length: at.length / 2 }, (_, i) => ground(at[i * 2]!, at[i * 2 + 1]!));
  const made = await askFor({ type: 'ways', heights, things: sentThings(things), top }) as Sent;
  await turn();
  return receive(made);
}

/** Has the village's models made ready, `urls` by kind: the answer lays them where `things` stand. One that does not come leaves only its own place empty. */
export function readyVillage(urls: Record<string, string>, small: boolean) {
  const read = Promise.all(Object.entries(urls).map(async ([kind, url]) => {
    try { return [[kind, await fileAt(url)] as const]; } catch (err) { console.warn(`[hub] ${kind} did not load`, err); return []; }
  })).then((files) => { void askFor({ type: 'village', files: Object.fromEntries(files.flat()), small }); });
  return async (things: readonly Thing[], top: number): Promise<Laid<THREE.BufferGeometry>> => {
    await read;
    const { houses, about, floor, far, tower, roofs } = await askFor({ type: 'lay', things: sentThings(things), top }) as Laid<Sent>;
    return { houses: houses.map(({ kind, geometry }) => ({ kind, geometry: receive(geometry) })), about: receive(about), floor: receive(floor), far: receive(far), tower: tower && receive(tower), roofs: roofs && receive(roofs) };
  };
}
