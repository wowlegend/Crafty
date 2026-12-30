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
  Not worth a test: a constant repeated, a picture's or a sound's settings, that one function calls another, what a type
  asks for already (a field is there, a table has every key), a hash of an output (it is red at every change and says
  nothing about which are wrong).
- **Two players** (`tests/net/two-players.test.js`, vitest): anything a friend does, sees, wins or could break. `twoPlayers()`
  (`tests/_support/twoPlayers.js`) is a host and a friend, each with its own copy of the game, over the real protocol; set the
  delay and loss, move the clock with `seconds(n)`. A new mission adds its row to `FIGHTS`. A bug that is known and not yet
  fixed is a `known(...)` case with its reason: fix the bug and it goes red until you make it a plain `it`.
- **Play** (`tests/e2e/*.spec.js`, Playwright): only what needs a browser. One file a theme, one boot a file: a new check
  joins its theme's file as a `test.step`, and another size is a `setViewportSize`, not another boot. One that reads no pixel
  says `test.use({ lean: 'blind' })`: it draws nothing, and any of twenty Linux machines plays it. What draws waits for a Mac.
  Whatever a page of a spec throws fails it: a page that a spec opens for itself is given to `equip` (`_fixtures.js`).
  A spec that sees that nobody could play says it with `UNPLAYABLE` (`_boot.js`): the guard takes a landing back for that and for what throws, and only names the rest.
  `full.yml` runs them all on main. A landing waits only for the robot's title, first fight and reload, by keys and by fingers
  (`ci.yml`), half a minute of play: add nothing to it.

- **The robot player** (`node tests/robot/run.mjs`, `robot.yml`): plays the build players get from the title on, by the keys
  or the fingers a player has, and stops at the first thing a player could not get past. It reads the game through one
  read-only door (`src/robotEyes.ts`) and writes nothing. A new mission or system gets a leg: `tests/robot/missions/<id>.js`,
  a walk in the mission's own coordinates. If a leg stops, find out which is wrong, the game or the robot, and fix that one.
  On main it plays the whole journey after every landing, by keys, on a tablet, on a phone and on from an old save; on a pull
  request the first minutes, and the whole with the label `robot`. `git show refs/robot/<sha>-<keys|touch|phone|save|long|line|full|wild|mash>:log.txt`.
  On main and with the label all but `keys` and `long` play with dice of their own, and `phone`, `line` and `mash` in a land of their own, as New World
  makes one: the log's last line says which, and `--seed <dice>`, with `--land new` for those three, plays it again. `wild` presses New World at its end.
  A leg asks the game where a place is and how the land lies, never a number that held in the first land; `tests/world/new-lands.test.ts` walks ten lands
  from place to place in seconds. Something rare in a fight? Play fifty with fifty seeds before you say it is gone.
  `line` is a first visit over a line that cuts every file off halfway once (`--line drops`), `full` one that can keep nothing (`--storage full`).
- **Who presses anything** (`tests/robot/legs/anything.js`, the players `wild`, on from one of the old saves, and `mash`): at home, at a mission or a
  shrine, four hundred things nobody planned, and after every
  few the hero has to answer and the page to close. A new key goes in its `KEYS`; buttons it finds by itself. What it stops at is a fault
  even if no one would do that on purpose: its message ends with the last twelve things it did.
- **Speed** (`speed.yml`, `node scripts/perf/speed.mjs`): two builds take turns in one browser, never one after the other.
  Here, without a card: `--was <build> --now <build> --undrawn --tiers low --size 160x100 --chromium <path>` compares the page's
  own work. A new place that is heavy to draw gets a scene in `scripts/perf/_scenes.mjs`.
- **Old saves** (`tests/saves/`): a change to what a save holds writes one first (`write-save.mjs`, its README).
- **Screens** (`tests/e2e/every-screen.spec.js`): every page, counter and notice at eight sizes in both languages, read for
  what is cut off, covered, too small, too faint or not translated. A new panel joins by its flag in `PANEL_FLAGS`; how it is
  closed goes in the spec's `X`. Do not write a spec that looks for one word in one panel.
- **A phone** (`tests/phone/`, `phone.yml`, with a landing once three hours have passed and by the label `phone`): `run.mjs` opens the shipped
  build in an iPhone's own Safari in a simulator, with its address and its tabs showing, both ways up and after another app was
  in front, and says what is cut off, covered or under the notch; `first-visit.mjs` times a first load on a phone's line. The
  robot's own phone has the same low screen. `git show refs/phone/<sha>:log.txt`, and the pictures beside it.
- **What the robot does besides the journey**: it is turned, and put away for twenty minutes, in the middle of a fight, a mission
  and at the wheel; `works` cuts a tree, digs, builds and breaks with a picture at every half; `long haul` runs and fights for
  half an hour and weighs what the page and the card hold. In every fight and walk it stops when a monster stands five seconds in a wall, when the game takes the
  hero out of rock more than three times in six seconds (they are held there), when
  blows dig, or when eighty of them hurt nobody: what must hold everywhere goes there (`page/player.js`), not in a leg. `p.known(...)` says a fault that has an owner without turning red: the
  fix makes it a `p.fail`.
- **Brave, Firefox and Chrome** (`run.mjs --browser`, `browsers.yml`, with a landing once a day and by the label `browsers`), as they come, on a Mac; but the
  robot's presses and its mouse lock are made up there too, so what a browser does with a real mouse, Esc and the first sound is still to be tried by hand.
- **Pictures** (`node tests/pictures/run.mjs`, `pictures.yml`, two minutes, no browser): the land, each mission's place, every
  model and the cast, each part looked for by taking it away. A new place or kind of thing is an entry in `scenes.tsx` and what
  it must hold in `run.mjs`. Whether it is beautiful is for an eye: `npm run draw`, or `refs/pictures/<sha>`.
- **By hand** (`scripts/play/by-hand.mjs`, the label `by-hand`): somebody who knows nothing plays from the pictures alone, with
  the clock held while they look. For what no test can say: is it clear what to do. Give them a player's goal and nothing else.

Every test file has a process of its own. Sharing one would take a third of the time, but tables fill as modules load, and a test would go red by its neighbours.

What makes one mean something:
1. Prove the instrument before you assert an absence: "nothing moved" means nothing from a dead probe. Put the preconditions
   in the failure message (was the player alive, was input on, was the world built).
2. Never swallow a readiness wait: the test then runs in a world with no ground and no monsters, and passes.
3. Time things on the game's clock (`worldNow`, or stepped time for anything that moves). CI draws a few frames a second and
   may stall for seconds, and the world takes a stall as one capped step.
4. Aim at where the target stands inside the input event, not where it stood a wait ago.
5. A setup that needs a cliff or a wall builds one; the generated world will change under it.
6. Wait for the thing, never for a while. What an `import()` brings comes when the machine has read it: `await
   whenLoaded(() => screen.queryByTestId(...))` (`tests/_support/whenLoaded.js`), not `findBy` or `waitFor`, which give up
   after a second. A fake clock goes on only while the work under test sleeps on it, never while it hashes or loads.
7. A case has twenty seconds and a hook ten, on a machine that may be ten times busier than yours. Read the game at the top of
   the file, not in a hook, and take a case that lasts two seconds alone for one to make cheaper.

`tests/e2e/_boot.js` boots the game and enters play (`startPlayActive` for real input). `lean: 'blind'` (`_fixtures.js`)
stops the page drawing, for a rules spec that reads no pixel: several times the frame rate on CI. A page is lent its mouse lock
(`_support/lentLock.js`): the real one, in Chromium with no screen, floods the page with moves and leaves it a frame a second. `E2E_GPU=1` draws on the
machine's own GPU. Probes live in `scripts/visual/` and start their server with `_serve.mjs`.
Real Safari, on a Mac and in iPhone and iPad simulators, is `scripts/visual/safari.mjs` (`safari.yml`, asked for by hand or by
`[safari]` in a commit); it says what a simulator cannot tell about a phone. The Macs that GitHub lends give Safari itself no graphics card either
(`requestAdapter` null in 21 of 21 tries, Dec 24): the note about it is all that Safari shows there, whatever the page does.
