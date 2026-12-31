import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LeafLayers } from '../render/trees/leafLayers.ts';

/** What the browser keeps from one visit to the next. */
const store = new Map<string, unknown>();
vi.mock('./kept.ts', () => ({ shelf: () => ({
  one: async (key: string) => structuredClone(store.get(key)),
  put: async (things: Iterable<[string, unknown]>) => { for (const [key, thing] of things) store.set(key, structuredClone(thing)); },
}) }));
beforeEach(() => { store.clear(); vi.useFakeTimers({ toFake: ['setTimeout'] }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A visit that asks for the leaves over `line`: how often it asked for their pictures, and what it got. */
async function visit(line: () => Promise<unknown>) {
  vi.resetModules();
  const said: { answer?: { layers: LeafLayers } }[] = [], asked = vi.fn(line);
  const me = { location: { href: '' }, postMessage: (m: never) => { said.push(m); }, onmessage: null as ((e: MessageEvent) => Promise<void>) | null };
  vi.stubGlobal('self', me);
  vi.stubGlobal('fetch', asked);
  await import('./helper.worker.ts');
  let over = false;
  const all = me.onmessage!({ data: { n: 1, name: 'trees', ask: { type: 'layers' } } } as MessageEvent).then(() => { over = true; });
  while (!over) await vi.advanceTimersByTimeAsync(100);
  await all;
  return { asked: asked.mock.calls.length, layers: said[0]!.answer!.layers };
}

it('the leaves that stand in for lost pictures are not kept: the next visit asks for the pictures again', async () => {
  const lost = await visit(() => Promise.reject(new TypeError('Load failed')));
  expect([lost.asked > 0, lost.layers.lost]).toEqual([true, 'TypeError: Load failed']);
  expect((await visit(() => Promise.reject(new TypeError('Load failed')))).asked).toBe(lost.asked);
});
