import { afterEach, expect, it } from 'vitest';
import { makeLink } from './link.js';

const pipe = () => ({ readyState: 'open', bufferedAmount: 0, sent: [], send(d) { this.sent.push(d); this.bufferedAmount += d.byteLength ?? d.length; } });
let link;
afterEach(() => link.close());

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
