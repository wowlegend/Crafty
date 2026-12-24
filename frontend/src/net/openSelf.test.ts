import { beforeEach, expect, it, vi } from 'vitest';
import { KEPT, buildsIn, builtIn, heroIs, heroLeaves, openHome, openSelf, openWho } from './openSelf.ts';

const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }); });

it('home is the world where the most of theirs stands', () => {
  openWho();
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

it('what the page counts makes a first home and moves none', () => {
  openWho();
  buildsIn('open-1', 40); buildsIn('open-2', 400);
  expect(openHome()).toEqual({ name: 'open-1', n: 40 });
});

it('a guest who signs in on a borrowed tablet plays as themselves, and leaves its owner their house', () => {
  const owner = openWho(), guest = { who: 'ab'.repeat(16), home: { name: 'open-3', n: 90 } };
  builtIn('open-1', 50);
  for (const who of [guest, null]) {
    kept.set(KEPT, '{}'); heroIs(who);
    expect(openSelf()).toEqual(who);
    expect(openWho()).not.toBe(owner);
    kept.delete(KEPT); heroLeaves();
    expect(openSelf()).toEqual({ who: owner, home: { name: 'open-1', n: 50 } });
  }
});
