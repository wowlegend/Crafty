import { it, expect } from 'vitest';
import { STRINGS } from '../../src/i18n/strings.ts';
import { ZH_STRINGS } from '../../src/i18n/zhStrings.ts';
import { KEY_MAP } from '../../src/game/keyMap.ts';

const TABLES = Object.values(import.meta.glob(['../../src/i18n/*Strings.ts', '../../src/night/nightStrings.ts', '../../src/net/ui/coopStrings.ts', '../../src/fishing/strings.ts',
  '../../src/missions/strings.ts', '../../src/missions/*/words.ts', '../../src/ship/words.ts'], { eager: true })).flatMap(Object.values).filter((t) => t?.en && t['zh-CN']);
/** A key as a line names it: `{E}`, which is filled with the key it lies on now, or as it is: after "press" or "hold", after 按, or in parentheses or brackets. */
const NAME = '(Tab|Esc|ESC|Space|Shift|WASD|F\\d{1,2}|[A-Z]|\\d)(?![A-Za-z0-9.])';
const NAMED = [new RegExp(`\\{${NAME}\\}`, 'g'), new RegExp(`\\b(?:[Pp]ress|[Hh]old)\\s+${NAME}(?:\\s+or\\s+${NAME})?`, 'g'), new RegExp(`按住?\\s*${NAME}(?:\\s*或\\s*${NAME})?`, 'g'), new RegExp(`[(（[【]\\s*${NAME}\\s*[)）\\]】]`, 'g')];
const keysIn = (line) => NAMED.flatMap((shape) => [...line.matchAll(shape)].flatMap((m) => m.slice(1).filter(Boolean)));
const BOUND = new Set(KEY_MAP.flatMap(({ key }) => { const [from, to] = key.split(/[–-]/).map(Number); return to ? Array.from({ length: to - from + 1 }, (_, i) => `${from + i}`) : key === 'WASD' ? [key, ...key] : [key.toUpperCase()]; }));

it('every key a line teaches does something', () => {
  const lines = [STRINGS.en, ZH_STRINGS, ...TABLES.flatMap((t) => [t.en, t['zh-CN']])].flatMap((table) => Object.entries(table));
  const taught = lines.flatMap(([id, line]) => (typeof line === 'string' ? keysIn(line) : []).map((key) => [id, key]));
  expect(new Set(taught.map(([, key]) => key)).size, 'the lines name keys').toBeGreaterThan(5);
  expect(taught.filter(([, key]) => !BOUND.has(key.toUpperCase())).map(([id, key]) => `${id}: ${key}`)).toEqual([]);
});
