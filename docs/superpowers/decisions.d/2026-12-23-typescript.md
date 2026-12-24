# TypeScript: what was tried and not taken

The game, `src/`, has been strict TypeScript since 23 December 2026. No rewrite in another language: over half of the source calls three.js,
React or the page (`2026-12-24-rattle-test.md`).

- **`noUncheckedIndexedAccess`:** 6,000 reports, nearly all a row of numbers read in a loop. The 55 that read a record by a name were gone
  through: none was a mistake. **`exactOptionalPropertyTypes`:** 116, none a mistake.
- **ESLint:** its parser cannot read TypeScript 7. oxlint reads both languages, eight times as fast, with the same findings.
- **TypeGPU for shaders:** the same pixels and frame time, and it named six of six planted mistakes where three's nodes named three of five.
  Not used: every effect shares wind, water and shadows that are written in three's nodes, and two shader languages would split them.

What found real faults was a name that finds nothing (a sound, a notice, a table's key): it fails in silence, so its type is read off the thing
it names, as `audio/voiceNames.ts` does. A type is only as true as what is behind it: the event bus hands every subscriber four arguments,
also where the type says none, and only a second reader saw what that broke.
