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
- **Play** (`tests/e2e/*.spec.js`, Playwright): only what needs a browser. One file a theme, one boot a file: a new check
  joins its theme's file as a `test.step`, and another size is a `setViewportSize`, not another boot. `full.yml` runs them
  all on main on a real GPU. A landing waits for the groups named in `ci.yml`: add a spec there only if the game is not playable when it fails, it is
  steady, and its group stays under about 3 minutes.

- **The robot player** (`node tests/robot/run.mjs`, `robot.yml`): plays the build players get from the title on, by the keys
  or the fingers a player has, and stops at the first thing a player could not get past. It reads the game through one
  read-only door (`src/robotEyes.ts`) and writes nothing. A new mission or system gets a leg: `tests/robot/missions/<id>.js`,
  a walk in the mission's own coordinates. If a leg stops, find out which is wrong, the game or the robot, and fix that one.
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
