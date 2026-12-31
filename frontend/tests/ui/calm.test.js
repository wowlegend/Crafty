import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

// Reduced Motion is the game's own setting, and the device's until the player says otherwise (App.tsx): MotionProvider writes it on the page as
// `data-calm`. A style that asks the device instead goes on moving for whoever turned the setting on in the game.
const sheets = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

/** `:is(a, b)` said as two selectors. */
const spelled = (one) => { const is = /:is\(([^()]*)\)/.exec(one); return is ? is[1].split(',').flatMap((x) => spelled(one.replace(is[0], x.trim()))) : [one.trim()]; };
/** Each selector of a list, from the outermost thing it names to the one it is about, each as its tag, classes, attributes and ::part. */
const each = (list) => list.split(/,(?![^(]*\))/).flatMap(spelled).map((one) => ({
  one, steps: one.replace(/(?<!:):[a-z-]+(\([^()]*\))?/g, '').trim().split(/[\s>+~]+/).map((step) => step.match(/::[a-z-]+|\.?[a-z*][\w-]*|\[[^\]]+\]/gi) ?? []),
}));
/** `[data-is]` is of any `[data-is='now']`. */
const within = (few, many) => few.every((name) => many.some((own) => own === name || (name.endsWith(']') && own.startsWith(`${name.slice(0, -1)}=`)))), part = (step) => step.find((name) => name.startsWith('::'));
/** Whether everything `moving` is about is also what `still` is about. */
function covers({ says, steps }, moving) {
  const last = steps.at(-1), round = steps.slice(0, -1).flat().filter((name) => name !== '[data-calm]'), its = moving.steps.at(-1);
  if (/display:\s*none/.test(says)) return moving.steps.some((step) => within(last, step)); // gone, with all it holds
  if (last[0] === '*') return within(round, moving.steps.slice(0, -1).flat());
  return part(last) === part(its) && within(last, its) && within(round, moving.steps.flat());
}
/** The selectors of a sheet that move without end, and those of them that nothing stills under Reduced Motion. */
function restless(css) {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, on, says]) => each(on).map((it) => ({ ...it, says })));
  const still = rules.filter((r) => r.one.startsWith('[data-calm]') && /animation(-duration)?:\s*(none|1ms)|display:\s*none/.test(r.says)), moving = rules.filter((r) => /animation[^;]*\binfinite\b/.test(r.says));
  return { moving: moving.length, on: moving.filter((m) => !still.some((s) => covers(s, m))).map((m) => m.one) };
}

it('whatever moves without end stands still under Reduced Motion', () => {
  const { moving, on } = restless(sheets);
  expect(moving, 'SETUP: nothing in the sheets moves').toBeGreaterThan(8);
  expect(on).toEqual([]);
  expect(sheets).not.toMatch(/prefers-reduced-motion/);
});
it('a part of something stilled, or what shares a rule with it, is not taken for still itself', () => {
  expect(restless(`.crystals::after, .crystals > i, .heart > svg, .new-thing { animation: glow 1s infinite; } .crystals b { animation: glow 1s infinite; }
    [data-calm] .crystals > i { animation: none; } [data-calm] :is(.heart > svg, .crystals) { animation: none; }`).on).toEqual(['.crystals::after', '.new-thing', '.crystals b']);
});

it('it takes away light and sparks, and nothing that is read', () => {
  const gone = [...sheets.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, on, says]) => on.includes('[data-calm]') && /display:\s*none/.test(says)).flatMap(([, on]) => on.match(/\.[a-z][\w-]*/g) ?? []);
  expect(gone.toSorted()).toEqual(['.crate-burst', '.ending-adrift', '.ending-dawn', '.friend-was', '.spark']);
});
