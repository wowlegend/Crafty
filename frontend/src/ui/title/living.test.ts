import { afterEach, expect, it, vi } from 'vitest';
import { living } from './living.ts';
import { TALL } from './meadowShots.ts';

afterEach(() => { vi.unstubAllGlobals(); });

it.each(['Start is pressed while they arrive', 'one of them never comes'])('the title\'s moving meadow leaves no picture and no graphics context behind when %s', async (why) => {
  const open = new Set<object>();
  let contexts = 1, asked = 0, left = false;
  vi.stubGlobal('fetch', async () => { if (++asked === 1 && why.startsWith('one')) throw new TypeError('Load failed'); return { blob: async () => ({}) }; });
  vi.stubGlobal('createImageBitmap', async () => { const b = { width: 960, height: 2016, close() { open.delete(b); } }; open.add(b); left = why.startsWith('Start'); return b; });
  const gl = new Proxy({}, { get: (_, k) => (k === 'getExtension' ? (name: string) => (name === 'WEBGL_lose_context' ? { loseContext() { contexts--; } } : null) : k === 'getParameter' ? () => 'Apple GPU' : () => ({})) });
  await expect(living({ getContext: () => gl } as unknown as HTMLCanvasElement, TALL, () => {}, () => {}, () => left)).rejects.toThrow();
  await new Promise((r) => setTimeout(r, 0));
  expect(asked).toBe(3);
  expect({ pictures: open.size, contexts }).toEqual({ pictures: 0, contexts: 0 });
});
