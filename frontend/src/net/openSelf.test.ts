import { beforeEach, expect, it, vi } from 'vitest';
import { become, buildsIn, builtIn, giveBack, openHome, openSelf, openWho } from './openSelf.ts';

const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }); });

it('home is the world where the most of theirs stands', () => {
  builtIn('open-1', 3);
  expect(openHome()).toBe(null); // no house yet
  builtIn('open-1', 40);
  builtIn('open-2', 20); // a hut for the night, when the other was full
  expect(openHome()?.name).toBe('open-1');
  builtIn('open-2', 300);
  expect(openHome()?.name).toBe('open-2');
  builtIn('open-2', 0); // it is gone
  expect(openHome()).toBe(null);
});

it('a guest who signs in on a borrowed tablet plays as themselves, and leaves its owner their house', () => {
  const owner = openWho();
  builtIn('open-1', 50);
  const guest = { who: 'ab'.repeat(16), home: { name: 'open-3', n: 90 } };
  become(guest, true); become(guest, false);
  expect(openSelf()).toEqual(guest);
  giveBack(); giveBack();
  expect(openSelf()).toEqual({ who: owner, home: { name: 'open-1', n: 50 } });
  become({ who: 'nonsense' }, false);
  expect(openSelf()?.who).toBe(owner);
});

it('a guest who was never in an open world is nobody there yet, not the owner', () => {
  const owner = openWho();
  become(null, true);
  expect(openSelf()).toBe(null);
  const guest = openWho();
  become(null, false);
  expect([openWho(), guest === owner]).toEqual([guest, false]);
  giveBack();
  expect(openWho()).toBe(owner);
});

it('nobody moves in where there is no room to put by who was there', () => {
  const owner = openWho(), full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  become({ who: 'ab'.repeat(16), home: null }, true); become(null, true);
  full.mockRestore();
  expect(openWho()).toBe(owner);
});

it('what the page counts makes a first home and moves none', () => {
  buildsIn('open-1', 40); buildsIn('open-2', 400);
  expect(openHome()).toEqual({ name: 'open-1', n: 40 });
});
