// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { answerForNote, heldElsewhere } from './copiedTab.ts';
import { keepDoor, keepWait, readWait, takeDoor } from './leftOpen.ts';

const door = { room: { code: 'CDF234', secret: 's'.repeat(32) }, slot: 'local_1', inside: ['a'.repeat(16)], out: [] };
afterEach(() => { sessionStorage.clear(); vi.useRealTimers(); });

it('a door is found once, by the tab that left it, and not after the service has let it go', () => {
  keepDoor(door);
  expect([takeDoor(), takeDoor()]).toEqual([door, null]);
  vi.useFakeTimers({ toFake: ['Date'] });
  keepDoor(door);
  vi.setSystemTime(Date.now() + 6 * 60_000);
  expect(takeDoor()).toBe(null);
});

it('a friend waits at the door they were told of, and at no other', () => {
  keepWait('CDF234');
  expect(readWait('CDF235')).toBe(null);
  keepWait('CDF234', true, { x: 1.5, y: 30, z: -7, stood: true });
  const note = { asked: true, by: 'CDF234', at: { x: 1.5, y: 30, z: -7, stood: true } };
  expect([readWait('CDF234'), readWait('CDF234')], 'and a page that loads twice finds it twice').toEqual([note, note]);
});

it('a copied tab does not open the door that the first still holds', async () => {
  let open: string | null = 'CDF234';
  const stop = answerForNote(() => open);
  expect(await heldElsewhere('CDF234')).toBe(true);
  open = null;
  expect(await heldElsewhere('CDF234')).toBe(false);
  stop();
});
