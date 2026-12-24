// The door of a private world on Cloudflare: what it keeps, and for how long.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(ctx) { this.ctx = ctx; } } }));
const { Door } = await import('../../cloud/door.ts');
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

const CODE = 'CDFHJK', NAME = { first: 1, second: 1, colour: 0 }, WHERE = 'v=0\r\na=candidate:1 1 udp 1 203.0.113.7 5000 typ srflx';
/** A door on a store as Cloudflare has it, whose one alarm goes off when its time has come. */
function made() {
  const kept = new Map();
  let alarm = null;
  const kv = { get: (k) => structuredClone(kept.get(k)), put: (k, v) => { kept.set(k, structuredClone(v)); }, delete: (k) => kept.delete(k), list: () => [...kept] };
  const door = new Door({ storage: { kv, getAlarm: async () => alarm, setAlarm: async (at) => { alarm = at; }, deleteAll: async () => kept.clear() } }, {});
  return {
    ask: async (op, args) => (await door.ask(CODE, op, { code: CODE, ...args })).ok,
    holds: () => [...kept.keys()].map((k) => k.split(':')[0]).sort(),
    async after(minutes) {
      const to = Date.now() + minutes * 60_000;
      while (alarm !== null && alarm <= to) { vi.setSystemTime(alarm); alarm = null; await door.alarm(); }
      vi.setSystemTime(to);
    },
  };
}

it('says nowhere where two browsers were, three minutes after they told it, and holds the invite of a host who is away for twelve hours', async () => {
  const { ask, holds, after } = made(), { secret } = await ask('open');
  const { ticket: { slot, id } } = await ask('knock', { name: NAME, offer: WHERE });
  await ask('answer', { secret, slot, id, sdp: WHERE });
  await ask('knock', { name: NAME, offer: WHERE });
  expect(holds()).toEqual(['answer', 'knock', 'room']);
  await after(3);
  expect(holds()).toEqual(['room']);
  await after(60);
  expect(await ask('renew', { secret })).toEqual({});
  await ask('knock', { name: NAME, offer: WHERE });
  await ask('close', { secret });
  await after(3);
  expect(holds()).toEqual([]);

  const other = made();
  await other.ask('open');
  await other.after(13 * 60);
  expect(other.holds()).toEqual([]);
});
