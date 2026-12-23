# TypeScript, a file at a time, and a lint eight times faster

Kevin, 2026-12-23: "Should the entire codebase be rewritten to rust or typescript or rune or some other latest sota /
future-proof language ?" No rewrite. TypeScript, because half the code calls three.js and React directly; new files first,
then what every other file is built on, then whatever is being rewritten anyway.

**`npm run types`** (`scripts/dev/types.mjs`) runs TypeScript 7 over the game in about two seconds: TypeScript files strictly,
JavaScript loosely. It is in `npm run lint` and in the commit hook. **It compares with main instead of keeping a baseline
file:** the same check runs on the commit the branch left main at, and only what the branch added fails it. A baseline file
would conflict in every second PR, and a mistake that did reach main would stop everybody.

**In JavaScript it reports facts, not guesses.** Replayed over 70 landed PRs, the first version made 84 reports with one real
mistake among them: most were about shapes TypeScript had worked out by itself and the code then added a field to. Leaving
those out (`JS_GUESSES`, each with its reason) gave 16, and kept the mistake. What it found in the code as it stood:
- `rapier.BodyType` does not exist, so the test for a wall between a sound and the player threw every time, and Rapier takes a
  throw for a yes: flying rubble counted as walls and muffled what was behind it.
- `wardAt()` had stopped returning an object, so the bell cave's walls no longer won over what an old save had dug there.
- the store has no `playUISound`, so a friend knocking or joining made no sound.

**Types that arrive with a name are what make this worth having.** `useGameStore` was `any` to the checker; the store, the event
bus and `GameMethods` come first for that reason.

**oxlint in place of ESLint.** ESLint cannot read TypeScript 7: its parser needs TypeScript 6 beside it. oxlint reads both
languages by itself, has every rule we used but `no-restricted-syntax`, which is seven lines in `scripts/dev/lintRules.js`,
and takes 1.0 s where ESLint took 8.5. The findings on the whole repo were identical. 70 packages went.

**Tried and not taken:** strict settings for the JavaScript (6,000 reports, nearly all "this parameter has no type"); renaming
everything in one go (thirteen sessions have files open).
