# The Last Fire: agent instructions

An action RPG in the browser, live at crafty.neondrop.gg. It was called Crafty until 1 January 2027, and the repository, the address and
everything that is stored (`crafty_*`) keep that name: a new one there loses what players saved.

**First run `cd frontend && npm install && npm run orient`**: main, what is live, the open PRs, what waits to land, what is red and since which
commit. **New here?** Read [docs/HANDOVER.md](docs/HANDOVER.md) next: the lines of work, what is settled, what not to do again.

## Standing principle (Kevin)

**Nothing is locked.** The game, its architecture, its design, these rules and any past decision, Kevin's included, may
be changed or deleted as you judge best (2026-12-23: "you have full autonomy to enhance anything and everything including
any of my past decisions . You can rewrite the entire game if you want"). Ask him nothing unless only he can answer.
The aim is a SOTA game: visuals first, then gameplay, performance, sound. Use the best tools there are today. A great game
that nobody finds has failed: before new work, ask whether it brings players or keeps them, judged by the count in `cloud/tally.ts`, whether it
is too early, and what it gives away. Plans, prices, partners and forecasts stay out of this repo: it is public.

Judge work by what the player gets. Run it, look at it, play it. A test, a document or a rule that does not protect
something a player would notice is a cost: delete it.

## Landing: a PR, then one command

1. One job to a branch, named `cloud/<account>-<job>` or `mac/<account>-<job>`, and a PR whose title says what it does for players
   (HANDOVER, "Whose work is whose", has the account's mark).
2. `cd frontend && node scripts/dev/land.mjs go --wait`, as soon as the PR is open. Do not merge by hand, merge main first or wait for
   your own green. Exit 0 landed, 1 stopped with the reason, 3 call it again. Without `--wait` you may carry on and look at
   `land.mjs status` later, but not for a PR that edits a workflow. `land.mjs help` has `--first` (a rewrite of many files) and `--now`.
3. Stopped: a conflict, a red check, or your branch takes out what others just landed. Merge `origin/main`, fix it, push, `go` again.
4. **Landed is not live:** main goes live once an hour at most. Say "live" only of the commit that `land.mjs status` names, never from a merge.
5. **What is red since your landing is yours, and comes before new work.** Everything slow runs on main afterwards: every spec, nine robots that
   play the whole game, pictures, phones, browsers, speed. `orient` says what each found and at which commit; landings share a run.
   Evidence: `git fetch origin refs/robot/<full sha>-<player>` (or `refs/phone/`, `refs/pictures/`, `refs/look/`), then `git show FETCH_HEAD:log.txt`.
   The guard reverts a game that cannot be played; anything else gets the label `broke-main` on its PR.

Land small and often. A big rewrite lands in steps that each leave the game playable, behind a `?flag` until it is better than what it
replaces; then delete what it replaced. A change that makes a spec wrong changes or deletes that spec in the same PR.

## Look at it

- **While you work:** `npm run draw -- scene.tsx --finish` draws any piece of the game to a PNG in seconds, with no browser and no graphics card: a
  model, a hall, the whole land at an hour of the day. Look many times. In a cloud container `docs/HANDOVER.md` says what it needs.
- **On a real card:** the label `look` on the PR shoots it at every push, in about an hour. Labels `robot` (the whole journey), `corners` (some
  hundreds of short scenes), `phone` and `browsers` (once each) ask for those. Mac runners are few: ask for what you will read.

## Bright lines

- Spend no money. Never force-push or rewrite pushed history on main. No send outside this repo without Kevin's OK.
- The repo is public: no secret, no home path, nothing about a machine (`opsec-scan` checks every push).
- Every commit is by `wowlegend`, author and committer, and carries no AI footer ("Generated with", "Co-Authored-By"). The hooks and the train
  see to it (`frontend/scripts/dev/names.mjs`): never set another name, and leave the `Made-by:` line they end a cloud commit with.
- Never make a check pass by skipping it, widening its timeout or loosening it. Fix the game, or change a wrong test and
  say why, or delete a test that protects nothing.
- Only Kevin: how it feels on a real device, the audio mix by ear, account sign-ins, anything that costs money.

## The code

`frontend/` is the app: run npm from there. `src/` the game, `tests/` and `src/**/*.test.*` the tests, `tests/e2e/` what needs a browser, `scripts/`
the tools. React 19, R3F, three.js on WebGPU, Vite, Rapier, zustand, miniplex; strict TypeScript, imports with the real extension. `npm run dev` ·
`build` · `lint` · `types` · `test:unit` · `test:e2e`. The dev server and the e2e build carry the test bridge (`window.__craftyTest`), the
shipped build does not. `lint`, `types` and the tests say nothing on main, so what they say is yours.

**Read the rule file before your first edit in its area.** Cloud sessions never load these by themselves:

| Before you edit | Read `.claude/rules/` |
|---|---|
| anything in `frontend/src/` | `structure.md` (what goes where) and `game-code.md`; `coop.md` too when it places, moves, hurts, times or rewards something in the world |
| input, menus, panels, the HUD, pointer lock | `input-and-pointer-lock.md` |
| the player's movement, a body, a `useFrame` that moves something | `physics.md` |
| the ground, its mesh, what grows on it or its materials | `voxel-mesher.md` |
| a test, a spec, a probe or a script | `gates-and-probes.md` |
| `memory/registry.jsonl` | `registry.md` |

## Rules that keep biting

- **Shipped is not reached.** A feature that compiles and passes its tests may never run. Prove it in the running game.
- Game time is the game's clock, not the wall's: a slow machine draws one frame a second.
- No emoji in `frontend/src/` (write `\u{}` escapes). Comments say why, and only when the code cannot.
- Anything you launch, you kill: browsers in a `finally`, the vite process group.
- Say what you saw this turn about CI or the live site, never what you remember.

## Review

Every change to the game is read by somebody who did not write it, after it lands, in batches: `orient` says when one is due, and
`.claude/skills/read-landings/SKILL.md` is how. Before landing, get a fresh reader (given the diff and not your conclusion) only where a fault does
its harm at once: saves, what friends' browsers send each other, `frontend/api/`, the landing scripts. Helpers run on the session's own model.

## Where things are written down

- **How a thing works:** the top of its source file. **Why it is so,** where the code cannot say: `docs/superpowers/decisions.d/`, a short dated file.
- **What must hold** and has bitten twice: a type, else `frontend/oxlint.config.ts` with the fix in its message, else one line in a rule file.
  `npm run lint` holds these pages to a size and to files that exist (`scripts/dev/rules.mjs`): to add a line, cut one.
- **What is going on:** `docs/HANDOVER.md`. Change your line on it when a big piece of yours lands or stops half done.
- **Open work:** `memory/registry.jsonl`, one row per thing a player would notice. Fixed means the row is deleted.
- No plans, specs, audits or status files: a plan is a PR's text, and git keeps what was. What stopped being true is deleted, not marked.
- These instructions are reviewed twice a week by `.claude/skills/harness-review/SKILL.md`. Found one wrong? Fix it in your PR.
