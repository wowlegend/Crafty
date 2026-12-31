# The Last Fire: agent instructions

The Last Fire is an action RPG in the browser, live at crafty.neondrop.gg. It was called Crafty until 1 January 2027, and the repository,
the address and everything that is stored (`crafty_*`) keep that name: a new one there loses what players saved. **First run `cd frontend && npm run orient`**: main, what is
live, the open PRs, what is waiting to land and whether main is healthy. **New here?** Read [docs/HANDOVER.md](docs/HANDOVER.md) next: what
each line of work is doing, on which branch, what comes next and what not to do again.

## Standing principle (Kevin)

**Nothing is locked.** The game, its architecture, its design, these rules and any past decision, Kevin's included, may
be changed or deleted as you judge best (2026-12-23: "you have full autonomy to enhance anything and everything including
any of my past decisions . You can rewrite the entire game if you want"). Ask him nothing unless only he can answer.
The aim is a SOTA game: visuals first, then gameplay, performance, sound. Use the best tools there are today.

Judge work by what the player gets. Run it, look at it, play it. A test, a document or a rule that does not protect
something a player would notice is a cost: delete it.

## Landing: a PR, then one command

1. Branch, commit, push, open a PR. A branch is named by where the work runs, then the job in a few plain words: `cloud/caves-grown`, `mac/…`.
   One job to a branch, and it goes once it is merged. Its own checks (`ci.yml`) take about two minutes: lint, types, the build, the shipped
   bundle booting, and the logic tests. The car that lands it also has the robot play the build: the title, the first fight, a
   reload. Every play spec runs on main, minutes after.
2. `cd frontend && node scripts/dev/land.mjs go --wait`. The train (`.github/workflows/land.yml`) puts a
   ready PR in a car within a minute, checks up to three cars side by side, each on top of the ones ahead of it, and
   moves main as they pass. **Landed is not live:** main goes live once an hour at most, with
   every landing since the last (`scripts/ci/live.mjs`); a fix to a live game that cannot be played goes at once with `go --now`. The old address
   (crafty-game.vercel.app) sends players on, or keeps them while `public/home.json` says `false`; it gets its versions by itself, one in three hours at most. `land.mjs status` says which commit the
   live page serves, when the next version goes out, and whether Cloudflare built the last; never say live from a merge. A conflict or a red check is told on the PR as soon as it is seen. No lock, no turn to wait for, no need to
   merge main yourself or to wait for your own green first. Exit 0 landed, 1 stopped with the reason, 3 call it again.
   You may also run `go` without `--wait` and carry on; look at `land.mjs status` later.
   A rewrite of many files goes with `go --first`: a PR that changes the same lines then waits for it.
   It loses that place when its check is red or nothing moves on it for ten minutes; `go --first` again gives it back.
3. Stopped means a conflict or a red check: merge `origin/main` into the branch, fix it, push, `go` again.
4. After the landing `full.yml` runs every spec, what draws on a real GPU. When something broke, the guard finds the landing that did
   it. A game that cannot be played is reverted by itself; anything else is named on main's `full suite` status and the PR
   gets `broke-main`: **if it is yours, fix the game or the spec next, before new work.**
5. A landing that touches the picture or the frame loop is timed on a Mac against the last good build (`speed.yml`, about a
   quarter of an hour). `speed` in `npm run orient` says SLOWER with the scene and whose it is: **if it is yours, look at it.**
6. Nine robots play the whole game after a landing, three of them in a land nobody has seen; `robots`, `pictures`, `iPhone` and `browsers` in `npm run orient` say what
   each last found on main. **RED since your landing: read it first** (`git fetch origin refs/robot/<sha>-<player>`, then `git show FETCH_HEAD:log.txt`).

Land small and often: a PR that does one thing rides, bisects and reverts cleanly. A big rewrite lands in steps that each
leave the game playable, behind a `?flag` until it is better than what it replaces; then delete what it replaced.
A change that makes a spec wrong changes or deletes that spec in the same PR.

**See it first:** `npm run draw -- scene.tsx --finish` draws any piece of the game to a PNG in 5 to 15 seconds, on any machine,
with no browser and no graphics card: a model, a mission's hall, the whole land at an hour of the day
(`scripts/dev/draw.mjs` says how). Look at what you made there, many times, before you ask for the real card.

**Looks:** a visual PR with the label `look` (`gh api repos/wowlegend/Crafty/issues/<n>/labels -f 'labels[]=look'`) is
shot on a real GPU in about ten minutes, again at every push; main is shot once an hour. `git fetch origin refs/look/<sha>`
has the frames. It holds nothing. Read them, before or after landing, and fix what looks wrong. Label only what you will
read: these machines are few, and the full suite needs them. Your own workflow asks for a Mac in a lane (`scripts/dev/lanes.mjs`; the hook checks).

## Bright lines

- Spend no money. Never force-push or rewrite pushed history on main. No send outside this repo without Kevin's OK.
- The repo is public: no secret, no home path, nothing about a machine (`opsec-scan` checks every push).
- Every commit is by `wowlegend`, author and committer, and carries no AI footer ("Generated with", "Co-Authored-By"). `npm
  install`, the hooks and `land.mjs` see to it (`frontend/scripts/dev/names.mjs`): never set another name. They also end the
  message of a cloud commit with what made it, `Made-by: cloud session` or `Made-by: crafty train`: leave that line.
- Never make a check pass by skipping it, widening its timeout or loosening it. Fix the game, or change a wrong test and
  say why, or delete a test that protects nothing.
- Only Kevin: how it feels on a real device, the audio mix by ear, account sign-ins, anything that costs money.

## Layout

APP is `frontend/`: run npm from there. Source `frontend/src/`, tests `frontend/tests/` and `frontend/src/**/*.test.js`,
browser specs `frontend/tests/e2e/`, tools `frontend/scripts/`. React 19, R3F, three.js, Vite, Rapier, zustand, miniplex;
npm. `npm run dev` · `build` · `lint` · `types` · `test:unit` · `test:e2e`. The vite dev server and the e2e build (`vite build --mode e2e`, what the play specs run on) carry the test bridge
(`window.__craftyTest`); the production build does not. After a clone: `npm install` in `frontend/`, which
also turns on the commit hook (it lints, type-checks and tests what a commit touches, in seconds).

**The game is TypeScript**, strict (`.ts`, or `.tsx` with markup): imports written with the real extension (an old `./x.js` still
finds its `x.ts`), types for what crosses the file's edge and inference inside. `npm run types` (3 seconds, in the hook and in
`lint`) says nothing on main, so whatever it says is yours.

**Read the rule file before your first edit in its area.** Cloud sessions never load these by themselves:

| Before you edit | Read `.claude/rules/` |
|---|---|
| anything in `frontend/src/` | `structure.md` (what goes where) and `game-code.md`; `coop.md` too when it places, moves, times or rewards something in the world |
| input, menus, panels, the HUD, pointer lock | `input-and-pointer-lock.md` |
| the player's movement, a body, a `useFrame` that moves something | `physics.md` |
| the ground, its mesh or its materials | `voxel-mesher.md` |
| a test, a spec, a probe or a script | `gates-and-probes.md` |
| `memory/registry.jsonl` | `registry.md` |

## Rules that keep biting

- **Shipped is not reached.** A feature that compiles and passes its tests may never run. Prove it in the running game.
- Game time is the game's clock, not the wall's: a slow machine draws one frame a second.
- A rule that a machine can check goes in a type, or else in `frontend/oxlint.config.ts` with the fix in its message, not in
  prose here.
- No emoji in `frontend/src/` (write `\u{}` escapes). Comments say why, and only when the code cannot.
- Anything you launch, you kill: browsers in a `finally`, the vite process group.
- Say what you saw this turn about CI or the live site, never what you remember.

## Review

**Every change to the game is read by somebody who did not write it, after it lands**, in batches, so that no landing waits.
`npm run orient` says how much is unread and when a batch is due; `.claude/skills/read-landings/SKILL.md` is how; `memory/reads/` says up
to which commit it was done and what was found. Green checks are not a read: on 2026-12-24 the first such read of a day of green landings found 104 real faults.

Before landing, get a fresh reader (`/code-review`, or a subagent given the diff and not your conclusion) where a fault does its harm at
once: saves, what friends' browsers send each other, `frontend/api/`, the landing scripts. Skip it for the rest. Reviewers and helpers run on the
session's own current model.

## Where things are written down

- **What is going on:** `docs/HANDOVER.md`, one page: each line of work, where its unfinished work is, what comes next, what was settled and what was
  tried in vain. Change your line on it when a big piece of yours lands or stops half done.
- **Why a thing is so,** where the code cannot say it: `docs/superpowers/decisions.d/`, a short dated file. How a thing works belongs at the top of its
  source file, what must hold in a rule file. A document that stopped being true is deleted, not marked.
- **Open work:** `memory/registry.jsonl`, one row per thing a player would notice. `npm run orient -- --registry` counts
  it by area; add an area or a word to list rows. Fixed means the row is deleted.
- **These instructions** are reviewed twice a week by `.claude/skills/harness-review/SKILL.md`. Found one wrong? Fix it in
  your PR.
- No plans, specs, audits or status files in the repository: a plan is a PR's text, and the git history keeps what was.
