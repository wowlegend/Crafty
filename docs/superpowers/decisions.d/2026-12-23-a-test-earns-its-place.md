# A logic test earns its place by a bug only it notices (2026-12-23)

2,360 small bugs were planted in the game, one at a time (a step left out, a condition turned round, a number halved), and
every test that reaches each was run. The 774 test files noticed 60% of them, and 280 of the 594 files that reach the game's
own code noticed nothing that another file did not.

- **156 files (9,400 lines) went.** Each was tried again on bugs of its own: all were noticed elsewhere, by a file that stays.
  Of 1,340 planted bugs that the suite still noticed before, 1,338 are noticed after.
- **Kept though nothing of theirs was unique:** what planting cannot show (every string has its words in both languages, every
  item has a source and a use, no secret in the repo), the land's own rules while the land is being rebuilt, and the player
  shut in a block, which has come back three times.
- **The mesher's output pinned to the byte went first.** It noticed every bug in the land and every intended change alike, so
  it hid which tests of the land mean something.
- `npm run plant -- src/<file>` is the instrument, for whoever writes a test next. No number is a gate: a bug nobody notices
  is a line to look at, and the question is whether a player would.
- Tests sharing one process instead of one each would run in a third of the time. Not done: registries that fill as modules
  load then depend on which test ran first, and a test that is red by its neighbours is worse than a slow one.
