# The logic tests on a busy machine

The logic tests were run again and again with four to twenty processes for each four cores. What went red by chance was the
tests' own doing, not the game's:

- **A wait with a limit of its own.** `findBy` and `waitFor` give up after a second. What they waited for was an `import()`,
  and reading a file takes as long as the machine is busy. `whenLoaded` (`tests/_support/whenLoaded.js`) waits for the
  imports, and the linter turns the others down in a logic test. What is unzipped or compiled off the thread is no import:
  such a file awaits the load itself before its first test (found by making both slow, which turned three files red).
- **A fake clock moved while real work went on.** The invite service hashes on a thread; the test let five milliseconds of
  its clock pass for every turn that took, until the room had closed. The clock now goes on only while the service sleeps.
- **The game compiled in a hook.** Two players' first page took three seconds alone, and a hook has ten. It is read when
  the file is.
- **Seconds of plain work in one case or hook.** Those got cheaper, not longer limits. Most of it was waste: the monsters'
  map of ways made anew four times a second because the test's ground never said that it had not changed (a ground a test
  stands in needs `getGroundRev` too), 250,000 columns looked at after enough had been found, every key looked for in every
  file.

`?ground=cubes` is no longer walked beside the smooth land: the bound is now one walk in twenty stopped (none is today), not
as many as on the cubes (65 of 200).
