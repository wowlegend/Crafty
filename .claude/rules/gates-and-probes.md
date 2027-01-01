---
paths:
  - "frontend/tests/**"
  - "frontend/scripts/**"
  - "frontend/src/**/*.test.*"
---
# Tests and probes

**Test what the game does, never how its code reads.** A test that opens a source file and matches text breaks on every
rewrite and has caught nothing a player saw. A rule about code belongs in `oxlint.config.ts`.

**A test earns its place by a bug that only it notices.** Before you add a file, look for the one that already drives that module and add a case there;
after, `npm run plant -- src/<file>` plants small bugs in it and lists those no test noticed. Not worth a test: a constant repeated, a picture's or a
sound's settings, that one function calls another, what a type asks for already, a hash of an output.

## Where a new check goes

| What | Where |
|---|---|
| Rules, numbers, state, workers, saves: most tests | `*.test.ts`, vitest. Drive the real module and step the real loop (`tests/gates/_r3f.jsx`) rather than mocking it |
| Anything a friend does, sees, wins or could break | `tests/net/two-players.test.js`, host and friend over the real protocol. A new mission adds its row to `FIGHTS` |
| What needs a browser | `tests/e2e/*.spec.js`: one file a theme, one boot a file, so a new check is a `test.step` and another size a `setViewportSize`. Reads no pixel? `test.use({ lean: 'blind' })`. A page it opens itself goes to `equip` |
| A page, a counter, a notice | `tests/e2e/every-screen.spec.js` finds a panel by its flag in `PANEL_FLAGS`; how it is closed goes in the spec's `X` |
| A new mission or system, played | a leg of the robot, `tests/robot/missions/<id>.js`, in the mission's own coordinates; a scene in `tests/robot/corners/` for one behaviour |
| What must hold in every fight and walk | the robot's `tests/robot/page/player.js`, not a leg |
| A new place or kind of thing in the picture | `tests/pictures/scenes.tsx`, and what it must hold in `run.mjs` |
| A new place that is heavy to draw | a scene in `scripts/perf/_scenes.mjs` |
| A change to what a save holds | write an old save first (`tests/saves/README.md`) |
| A new key | `KEYS` in `tests/robot/legs/anything.js`, the robot that presses anything |
| Is it clear what to do? | somebody plays from the pictures alone (`scripts/play/by-hand.mjs`). Give them a player's goal and nothing else |

A landing waits for the robot's title, first fight and reload (`ci.yml`), half a minute of play: add nothing to it. All else runs on main afterwards.

## The robots

`tests/robot/run.mjs` plays the build players get, by the keys or fingers a player has, and stops at the first thing a player could not get past. Its
header has every option, `robot.yml`'s what runs when. A pull request gets the first minutes, and the whole with the label `robot`.
- If a leg stops, find out which is wrong, the game or the robot, and fix that one. What the one that presses anything stops at is a fault even if no one
  would do that on purpose.
- The last line of a log says how to play that run again: its dice, and its land. Something rare in a fight? Play fifty with fifty seeds before you say it is gone.
- A leg asks the game where a place is and how the land lies, never a number that held in the first land.
- `p.known(...)` says a fault that has an owner without turning red: the fix makes it a `p.fail`.
- In every browser the presses and the mouse lock are made up. What a real mouse, Esc and the first sound do is tried by hand.

## What makes one mean something

1. Prove the instrument before you assert an absence: "nothing moved" means nothing from a dead probe. Put the preconditions
   in the failure message (was the player alive, was input on, was the world built).
2. Never swallow a readiness wait: the test then runs in a world with no ground and no monsters, and passes.
3. Time things on the game's clock (`worldNow`, or stepped time for anything that moves). CI draws a few frames a second and
   may stall for seconds, and the world takes a stall as one capped step.
4. Aim at where the target stands inside the input event, not where it stood a wait ago.
5. A setup that needs a cliff or a wall builds one; the generated world will change under it.
6. Wait for the thing, never for a while: `await whenLoaded(() => screen.queryByTestId(...))` (`tests/_support/whenLoaded.js`) for what an `import()`
   brings. A fake clock goes on only while the work under test sleeps on it, never while it hashes or loads.
7. A case has twenty seconds and a hook ten, on a machine that may be ten times busier than yours. Read the game at the top of
   the file, not in a hook, and take a case that lasts two seconds alone for one to make cheaper.
8. Speed: two builds take turns in one browser, never one after the other (`scripts/perf/speed.mjs`, `--undrawn` on a machine with no card).
9. A spec that sees that nobody could play says it with `UNPLAYABLE` (`tests/e2e/_boot.js`): the guard takes a landing back for that and for what throws,
   and only names the rest.

Every test file has a process of its own. Sharing one would take a third of the time, but tables fill as modules load, and a test would go red by its neighbours.
