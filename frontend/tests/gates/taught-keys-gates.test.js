import { it, expect } from 'vitest';
import { STRINGS } from '../_support/everyWord.js';
import { KEY_MAP } from '../../src/game/keyMap.ts';

/** A key as a line names it: `{E}`, which is filled with the key it lies on now, or as it is: after "press" or "hold", after 按, or in parentheses or brackets. */
const NAME = '(Tab|Esc|ESC|Space|Shift|WASD|F\\d{1,2}|[A-Z]|\\d)(?![A-Za-z0-9.])';
const NAMED = [new RegExp(`\\{${NAME}\\}`, 'g'), new RegExp(`\\b(?:[Pp]ress|[Hh]old)\\s+${NAME}(?:\\s+or\\s+${NAME})?`, 'g'), new RegExp(`按住?\\s*${NAME}(?:\\s*或\\s*${NAME})?`, 'g'), new RegExp(`[(（[【]\\s*${NAME}\\s*[)）\\]】]`, 'g')];
const keysIn = (line) => NAMED.flatMap((shape) => [...line.matchAll(shape)].flatMap((m) => m.slice(1).filter(Boolean)));
const BOUND = new Set(KEY_MAP.flatMap(({ key }) => { const [from, to] = key.split(/[–-]/).map(Number); return to ? Array.from({ length: to - from + 1 }, (_, i) => `${from + i}`) : key === 'WASD' ? [key, ...key] : [key.toUpperCase()]; }));

it('every key a line teaches does something', () => {
  const lines = Object.values(STRINGS).flatMap((table) => Object.entries(table));
  const taught = lines.flatMap(([id, line]) => (typeof line === 'string' ? keysIn(line) : []).map((key) => [id, key]));
  expect(new Set(taught.map(([, key]) => key)).size, 'the lines name keys').toBeGreaterThan(5);
  expect(taught.filter(([, key]) => !BOUND.has(key.toUpperCase())).map(([id, key]) => `${id}: ${key}`)).toEqual([]);
});
