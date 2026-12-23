# A robot plays the game from the title on

**Why.** The browser specs each set up one situation through the test bridge, on a build no player gets. Nothing showed that
a new player can get from the title to the end, on a keyboard and on a tablet.

**What.** `tests/robot/run.mjs` serves the production build, puts a stepped clock and the robot in the page, and plays legs in
order: each starts where the last one ended. It has a person's limits (it turns at a wrist's speed, answers a windup late,
aims a few degrees off) and a person's controls: key, mouse and finger events at the element under the point, so a control
that is covered, missing or dead stops it. It sees through the store on `window` and one read-only door,
`src/robotEyes.ts`. It never writes to the game, but for the death leg's mortal blow. Nothing is drawn except the picture at
the end of each leg, so 22 minutes of play take under 5 on a runner without a GPU.

**Mission legs** are walks in the mission's own coordinates (`tests/robot/missions/`), copied from the missions' play tests.

**With `--keep-going`** a leg that stops costs only itself: the next begins from the save of the last good one.

**Not a landing check.** A stop is information on a pull request, and on main it names the first thing a player cannot get
past. It becomes a check when it has been steady for a while.

**The clock must own everything that tells time**: an event's `timeStamp` (the game times a held button by it) and the
browser's own `animate` (Motion starts it at a time read off the page's clock). Each cost a leg before it was found.

**Slow is nearly always the software renderer.** Every call into WebGL waits for what was drawn before it, so one draw that
slips past the robot's blindness makes each step a hundred times slower (`tests/robot/page/index.js` names them all; the
land's comes through an extension). `--profile` shows it at once.
