// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const visit = async () => { vi.resetModules(); const { firstTime } = await import('./firstTime.ts'), { thickOn } = await import('./crowns.ts'); return { firstTime, thickOn }; };
beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); });

it('a page that died under its first pictures comes back with the painted grass, for a week', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const first = await visit();
  expect(first.thickOn('med')).toBe(true);
  first.firstTime.begins();
  const next = await visit();
  expect(next.thickOn('med')).toBe(false);
  next.firstTime.begins();
  expect((await visit()).thickOn('high')).toBe(false);
  vi.setSystemTime(Date.now() + 8 * 86_400_000);
  expect((await visit()).thickOn('med')).toBe(true);
});

it('a page that was closed, or that had it stand a while, is no such page', async () => {
  const a = await visit();
  a.firstTime.begins();
  window.dispatchEvent(new Event('pagehide'));
  const b = await visit();
  expect(b.thickOn('med')).toBe(true);
  b.firstTime.begins();
  b.firstTime.proved();
  b.firstTime.begins();
  b.firstTime.lost();
  expect(b.thickOn('med')).toBe(true);
  expect((await visit()).thickOn('med')).toBe(true);
});

it('a card lost under its first pictures ends it for this visit alone', async () => {
  const { firstTime, thickOn } = await visit();
  firstTime.begins();
  firstTime.lost();
  expect(thickOn('med')).toBe(false);
  expect((await visit()).thickOn('med')).toBe(true);
});

it('and so does a card or a page lost while its lists and programs are being made', async () => {
  vi.stubGlobal('fetch', () => new Promise(() => {})); // still at it
  try {
    const here = await visit(), { Sward } = await import('./sward.ts');
    let lose = (_: { reason: string }) => {};
    void new Sward().load({ lost: new Promise((done) => { lose = done; }) } as never);
    const next = await visit();
    expect(next.thickOn('med'), 'the page died').toBe(false);
    lose({ reason: 'unknown' });
    await Promise.resolve();
    expect(here.thickOn('med'), 'the card was lost').toBe(false);
    expect((await visit()).thickOn('med')).toBe(true);
  } finally { vi.unstubAllGlobals(); }
});
