# A robot plays the game from the title on

**Why.** The browser specs each set up one situation through the test bridge, on a build no player gets. Nothing showed that
a new player can get from the title to the end, on a keyboard and on a tablet.

**What.** `tests/robot/run.mjs` serves the production build, puts a stepped clock and the robot in the page, and plays legs in
order: each starts where the last one ended. It has a person's limits (it turns at a wrist's speed, answers a windup late,
aims a few degrees off) and a person's controls: key, mouse and finger events at the element under the point, so a control
that is covered, missing or dead stops it. It sees through the store on `window` and one read-only door,
`src/robotEyes.ts`. It never writes to the game, but for the death leg's mortal blow. Nothing is drawn except the picture at
the end of each leg, so a night takes a minute or two on a runner without a GPU.

**Mission legs** are walks in the mission's own coordinates (`tests/robot/missions/`).

**Not a landing check.** A stop is information on a pull request, and on main it names the first thing a player cannot get
past. It becomes a check when it has been steady for a while.
