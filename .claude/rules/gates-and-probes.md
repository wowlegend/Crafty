---
paths:
  - "frontend/tests/**"
  - "frontend/scripts/**"
  - "frontend/src/**/*.test.*"
---
# Tests and probes

**Test what the game does, never how its code reads.** A test that opens a source file and matches text breaks on every
rewrite and has caught nothing a player saw. A rule about code belongs in `oxlint.config.ts`.

- **Logic** (`*.test.ts`, vitest, seconds): rules, numbers, state, workers, saves. Most tests belong here. Drive the real
  module and step the real loop (`tests/gates/_r3f.jsx`, a stepped clock) rather than mocking it.
  **A test earns its place by a bug that only it notices.** Before you add a file, look for the one that already drives that
  module and add a case there; after, `npm run plant -- src/<file>` plants small bugs in the file, one at a time, and lists
  those no test noticed (about a second each). Of 594 test files in December 2026, 280 noticed nothing another did not.
  Not worth a test: a constant repeated, a picture's or a sound's settings, that one function calls another, a hash of an
  output (it is red at every change and says nothing about which are wrong).
- **Two players** (`tests/net/two-players.test.js`, vitest): anything a friend does, sees, wins or could break. `twoPlayers()`
  (`tests/_support/twoPlayers.js`) is a host and a friend, each with its own copy of the game, over the real protocol; set the
  delay and loss, move the clock with `seconds(n)`. A new mission adds its row to `FIGHTS`. A bug that is known and not yet
  fixed is a `known(...)` case with its reason: fix the bug and it goes red until you make it a plain `it`.
- **Play** (`tests/e2e/*.spec.js`, Playwright): only what needs a browser. One file a theme, one boot a file: a new check
  joins its theme's file as a `test.step`, and another size is a `setViewportSize`, not another boot. `full.yml` runs them
  all on main on a real GPU. A landing waits only for the two in `ci.yml` (the game boots, plays, saves): they are the
  whole wait, so add none.

- **The robot player** (`node tests/robot/run.mjs`, `robot.yml`): plays the build players get from the title on, by the keys
  or the fingers a player has, and stops at the first thing a player could not get past. It reads the game through one
  read-only door (`src/robotEyes.ts`) and writes nothing. A new mission or system gets a leg: `tests/robot/missions/<id>.js`,
  a walk in the mission's own coordinates. If a leg stops, find out which is wrong, the game or the robot, and fix that one.
- **Speed** (`speed.yml`, `node scripts/perf/speed.mjs`): two builds take turns in one browser, never one after the other.
  Here, without a card: `--was <build> --now <build> --undrawn --tiers low --size 160x100 --chromium <path>` compares the page's
  own work. A new place that is heavy to draw gets a scene in `scripts/perf/_scenes.mjs`.
- **Old saves** (`tests/saves/`): a change to what a save holds writes one first (`write-save.mjs`, its README).

What makes one mean something:
1. Prove the instrument before you assert an absence: "nothing moved" means nothing from a dead probe. Put the preconditions
   in the failure message (was the player alive, was input on, was the world built).
2. Never swallow a readiness wait: the test then runs in a world with no ground and no monsters, and passes.
3. Time things on the game's clock (`worldNow`, or stepped time for anything that moves). CI draws a few frames a second and
   may stall for seconds, and the world takes a stall as one capped step.
4. Aim at where the target stands inside the input event, not where it stood a wait ago.
5. A setup that needs a cliff or a wall builds one; the generated world will change under it.

`tests/e2e/_boot.js` boots the game and enters play (`startPlayActive` for real input). `lean: 'blind'` (`_fixtures.js`)
stops the page drawing, for a rules spec that reads no pixel: several times the frame rate on CI. `E2E_GPU=1` draws on the
machine's own GPU. Probes live in `scripts/visual/` and start their server with `_serve.mjs`.
