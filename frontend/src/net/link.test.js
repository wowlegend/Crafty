import { afterEach, expect, it, vi } from 'vitest';
import { BUSY_MS, SILENT_MS, makeLink } from './link.ts';

const pipe = () => ({ readyState: 'open', bufferedAmount: 0, sent: [], send(d) { this.sent.push(d); this.bufferedAmount += d.byteLength ?? d.length; } });
let link;
afterEach(() => { link.close(); vi.useRealTimers(); });

it('a slow network gets the newest state, not a queue of old ones in front of the words that must arrive', () => {
  const safe = pipe(), fast = pipe();
  link = makeLink({ safe, fast });
  for (let i = 0; i < 100; i++) link.sendFast(new ArrayBuffer(700));
  expect(fast.bufferedAmount).toBeLessThan(3000);
  fast.bufferedAmount = 0; // it drained
  const before = fast.sent.length;
  link.sendFast(new ArrayBuffer(700));
  link.send({ t: 'hello' });
  expect([fast.sent.length, safe.sent]).toEqual([before + 1, ['.{"t":"hello"}']]);
});

it('a word that comes with the opening itself waits for whoever listens, in order', () => {
  const safe = pipe(), fast = pipe();
  link = makeLink({ safe, fast });
  for (const t of ['hello', 'then']) safe.onmessage({ data: `.{"t":"${t}"}` });
  const heard = [];
  link.onMessage = (m) => { heard.push(m.t); if (m.t === 'hello') link.onMessage = null; };
  expect(heard).toEqual(['hello']);
  link.onMessage = (m) => heard.push(m.t);
  safe.onmessage({ data: '.{"t":"last"}' });
  expect(heard).toEqual(['hello', 'then', 'last']);
});

it('a friend whose page is busy is kept while their browser still answers, and one who is gone is not', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  let wired = true, gone = 0;
  link = makeLink({ safe: pipe(), fast: pipe(), wired: () => wired, now: Date.now });
  link.onClose = () => { gone += 1; };
  vi.advanceTimersByTime(SILENT_MS * 2);
  expect(gone).toBe(0);
  wired = false;
  vi.advanceTimersByTime(2000);
  expect(gone).toBe(1);
  link = makeLink({ safe: pipe(), fast: pipe(), wired: () => true, now: Date.now });
  link.onClose = () => { gone += 1; };
  vi.advanceTimersByTime(BUSY_MS + 2000);
  expect(gone).toBe(2);
});

it('an offer waits at the door for as long as the host takes to open it', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  let gone = 0;
  const safe = { ...pipe(), readyState: 'connecting' }, fast = { ...pipe(), readyState: 'connecting' };
  link = makeLink({ safe, fast, now: Date.now });
  link.onClose = () => { gone += 1; };
  vi.advanceTimersByTime(BUSY_MS * 3);
  expect(gone, 'nobody had answered yet').toBe(0);
  safe.readyState = fast.readyState = 'open';
  safe.onopen(); fast.onopen();
  vi.advanceTimersByTime(SILENT_MS - 2000);
  expect(gone).toBe(0);
  vi.advanceTimersByTime(4000);
  expect(gone).toBe(1);
});
