# `npm run types` asks one checker for `src` (2027-01-01)

TypeScript 7 shares a project's files out among four checkers by their number in the list. One more file moved `game/saveSchema.ts` to a checker that had not read the store yet, and it knew none of the
store's fields: 63 mistakes in a file nobody had touched. `--checkers 1` reads them in one order, and is as fast.
