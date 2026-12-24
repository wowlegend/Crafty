import { beforeEach, expect, it, vi } from 'vitest';
import { rememberBuilt, rememberWorld } from './openLink.ts';

const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }); });

it('whoever built in one world is asked back there, also after a day on which it was full', () => {
  expect(rememberWorld('open-1', false)).toBe(false);
  rememberBuilt('open-1');
  expect(rememberWorld('open-2', false), 'another than home').toBe(true);
  rememberBuilt('open-2'); // a hut for the night
  expect(rememberWorld('open-2', true)).toBe(true);
  expect(kept.get('crafty.openHome')).toBe('open-1');
  expect(rememberWorld('open-1', true)).toBe(false);
  rememberWorld('open-1', false); // the house is gone
  expect(kept.has('crafty.openHome')).toBe(false);
});
