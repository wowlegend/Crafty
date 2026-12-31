import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

// Reduced Motion is the game's own setting, and the device's until the player says otherwise (App.tsx): MotionProvider writes it on the page as
// `data-calm`. A style that asks the device instead goes on moving for whoever turned the setting on in the game.
const sheets = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...sheets.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, on, says]) => ({ on, says }));
const names = (selector) => selector.match(/\.[a-z][\w-]*/g) ?? [];

it('whatever moves without end stands still under Reduced Motion', () => {
  const stilled = rules.filter((r) => r.on.includes('[data-calm]') && /animation(-duration)?:\s*(none|1ms)|display:\s*none/.test(r.says)).flatMap((r) => names(r.on));
  const moving = rules.filter((r) => /animation[^;]*\binfinite\b/.test(r.says)).map((r) => r.on.trim());
  expect(moving.length, 'SETUP: nothing in the sheets moves').toBeGreaterThan(8);
  expect(moving.filter((on) => !names(on).some((n) => stilled.includes(n)))).toEqual([]);
  expect(sheets).not.toMatch(/prefers-reduced-motion/);
});

it('it takes away light and sparks, and nothing that is read', () => {
  const gone = rules.filter((r) => r.on.includes('[data-calm]') && /display:\s*none/.test(r.says)).flatMap((r) => names(r.on));
  expect(gone.toSorted()).toEqual(['.crate-burst', '.ending-adrift', '.ending-dawn', '.friend-was', '.spark']);
});
