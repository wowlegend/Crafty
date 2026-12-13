# Crafty: agent instructions

**First, before anything else, run `cd frontend && npm run orient`.** It prints HEAD, GitHub's main and its CI, the
live deploy, open PRs, the cursor's task table and the registry's counts: answer questions about project state from it.

This is the one instruction file, loaded every session and after every compaction. One home per fact: a number here is
generated or absent, and history lives in git and `docs/superpowers/DECISIONS.md`.

## Standing principle (Kevin, DECISIONS 2026-10-28 items 14 and 16)

Crafty was built by far weaker models. **Nothing is locked:** the game, architecture, design and every element may be
changed or deleted as the command session judges best, with full autonomy. Ask Kevin nothing unless absolutely
needed; install any tool that helps. A decision stands while it earns its place; reverse it with a new dated DECISIONS
entry naming the one it supersedes. A lock label in a dated plan binds nothing. Kevin reviews one page, the Command
Record (`docs/superpowers/command-record.html`): an eli5 glance on top, a terse record below (DECISIONS 2026-10-31
items 280, 281), refreshed at every landing. Keep the public face and the docs SOTA.

**Record every non-routine decision in DECISIONS with its reason** (Kevin, 2026-10-27): a hard delete of a referenced
file, a new dependency, an external send he approved, a reversal. A large player-facing deletion also records the lived
or e2e proof that nothing still promised depends on what was cut. Archive a doc rather than delete it: a retired doc
stays reachable by a commit or tag that DECISIONS names.

## Priorities and pace (Kevin, DECISIONS 2026-12-13 item 595)

"Maximal agentic autonomy and minimal manual burdens", no needless caution. A PR merges on green `ci ok`; never
ask. Work only his hands can do goes on his Command Record list; never wait on it. **Visuals first** (graphics,
beauty, UI), then gameplay, performance, sound: a SOTA, future-proof game. The engine (R3F, Unity, Unreal) is chosen by
what looks and measures best. **RSI at every landing:** a reflection in its DECISIONS item, and the process fix (rule,
gate, hook, script) in the same PR or the next.

## Bright lines, and what stays Kevin's

- Spend no money (no usage credits, no paid service). Never force-push or rewrite pushed history.
- Commits carry no AI footer ("Generated with", "Co-Authored-By"). Never `--amend` or `reset`: a fix-up is a new
  commit. Never `--no-verify`.
- Only Kevin: real-device feel, the audio mix by ear, account sign-ins, S4 (multiplayer, money), `/code-review ultra`.
  An external send needs his OK, except publishing this repo's own public face (item 15).

## Layout: two levels

ROOT is the repo root: `docs/superpowers/` (plans, specs, DECISIONS, INDEX), `memory/` (ACTIVE_PLAN, STATUS,
registry, CHANGELOG, ARCHITECTURE, ROADMAP), `ci/`, `.githooks/`. APP is `frontend/`: source in `frontend/src/`,
tests in `frontend/tests/` plus colocated `frontend/src/**/*.test.js`, scripts in `frontend/scripts/`. **Run npm and
tests from `frontend/`.** The cwd drifts and resets after a compaction: never call a file missing from a relative
`ls`. A subagent starts blank: restate ROOT and APP in every brief; builders that share files run one after another.
Stack (versions in `frontend/package.json`): React 19, R3F, Vite, Rapier, zustand, miniplex; JavaScript, npm.

<!-- BEGIN MEASURED (regenerate: node frontend/scripts/ci/measure.mjs --write) -->
- **Size (measured):** **477 source files / 53,528 LOC** in `frontend/src`, plus 181 colocated tests.
- **Files ≥ 900 LOC (3):** `src/Components.jsx` 1690 · `src/store/useGameStore.jsx` 1434 · `src/QuestSystem.jsx` 1003. `doc-currency` checks the list exactly and the
  numbers within ±10%; regenerate before trusting one: `node frontend/scripts/ci/measure.mjs --write`.
<!-- END MEASURED -->

From `frontend/`: `npm run orient` · `npm run lint` · `npm run test:unit` · `npm run build` · `npm run test:e2e`
(Playwright, sharded in CI) · `node scripts/visual/lookbook.mjs` (eye-level frames, real GPU: the look acceptance
surface) · `bash ../ci/pipeline.sh --tier=certify` (CI's offline steps).

## Landing: how a change reaches main

Main deploys to the live site (Vercel) on every push; it is branch-protected (required check `ci ok`, strict). Every lane
is a branch and a PR; sessions land one at a time, oldest-queued first, by `frontend/scripts/dev/land.mjs` (its header
is the manual). Decisions go in `docs/superpowers/decisions.d/<branch>.md` as items `D+1`, `D+2`, numbered at landing;
registry rows are appended; the cursor, STATUS and Command Record change only under the lock. Then `land.mjs claim`
(exit 3: queued, claim later), `prepare` (merges main, folds the fragment, pushes), and once `ci ok` concluded
`success` on that sha, `finish` (fast-forwards main).

## Review and models (Kevin, 2026-10-27)

- **Models and effort.** Reviewers and verifiers run on Opus 5.5 at effort **xhigh, never max** unless Kevin asks
  ("only up to xhigh reviewers"), as Workflow stages (`agentType` `adversarial-reviewer-kz` or `repro-verifier-kz`,
  `model: 'claude-opus-5-5'`, `effort: 'xhigh'`; the Agent tool cannot set effort and those types pin max). Use Sonnet
  5.5 and Haiku 5.5 liberally, through Workflow `agent()` with the full model id and an explicit effort, never low.
- Per change range: a fresh `claude -p "/code-review xhigh <range>"`, never forked from the author, plus one pointed
  adversarial reviewer where a change crosses a runtime seam (render loop, physics, input timing). No agent reviews
  its own work: a model may block, only a command passes.

## SSD-light lanes (Kevin, 2026-10-28)

A reviewer's or verifier's throwaway copy is `cp -c -R` of the lane worktree with `frontend/node_modules` symlinked,
never `git clone` + `npm ci`. No local e2e or lookbook run unless a look question needs a real GPU, then one at a time;
CI runs the heavy suites.

## Browser and test-process hygiene (Kevin, 2026-07-13)

Anything you launch, you kill: close the browser in a `finally`, kill the vite process group. A lane reports leftovers
read-only (`pgrep`, `lsof`); the sweep (`kill-test-procs.sh`) is the command session's, after each lane (item 536).
Never say "all clean" after a run that bound a port. Measure load (`uptime`) before blaming a gate. Detail, with the
tab and `cmux` rules: `.claude/rules/gates-and-probes.md`.

## Invariants, each with its enforcer

- **Game-Loop Isolation:** never bind React reactive state (`useState`, zustand subscriptions) to `useFrame` or
  Rapier; read through refs, `.getState()` or miniplex queries. Enforcer: review.
- **No emoji in `frontend/src/`** (write `\u{}` escapes): `frontend/tests/gates/static-gates.test.js`.
- **Comments say why**, only when the code cannot (a constraint, an external fact with its version, an ordering
  invariant); no history or mutation receipts in code (item 15). Enforcer: review.
- **A new gate, or a changed assertion, is mutation-proven:** break the behaviour, see it go red under `dev/mutate.sh`
  (it restores), state it in a `Mutation-Proof:` trailer (`mutation-proof-trailer`). A source grep is not a gate (`gate-shape`).
- **Never weaken to pass:** no skip, widened timeout or loosened threshold; change a wrong test with the reason in the
  commit body. Enforcer: review.
- **A green gate is not a lived result:** test behaviour, not implementation; prove the entry point runs in the game
  (real-input e2e, a live probe); read a gate's denominator, not its tick.
- **Claims about CI, the deploy or any remote are observed in the same turn** (`npm run orient`). A registry row's
  `file:line` is a hypothesis until resolved against HEAD. A deferral is a registry row, never a TODO.
- **Edits:** read the exact lines first; AST-safe on `.js/.jsx` (Edit, never `sed`), whole code; stage files by
  name; commit in small verified units. Before a commit, read the staged diff for debug output and secrets; after a
  JSX or module-structure change, `npm run build` first (no hook builds). A rule that keeps being broken gets a gate, hook or deny rule, not more prose.
- **Rules that load at the moment of use** (`.claude/rules/`), when you touch a path they name; read the one that
  applies first: `game-code.md` (`frontend/src/`: looks, capture guards, the Player loop, engine core, design
  language), `gates-and-probes.md` (tests, scripts, every gate and where it runs), `input-and-pointer-lock.md`,
  `physics.md`, `voxel-mesher.md`, `registry.md` (a row's fields, lanes and how it closes).

## Building and judging

An unstarted lane carries a brief of one page or less linked to its reset-plan row; at lane start it writes a task
script of 300 lines or less with red-first steps and its gates (DECISIONS 2026-10-28 W1-H item 3): extend the gate
first and see it red, then build. Looks are judged on lookbook frames (`game-code.md`); the coherence pillars
(`docs/superpowers/specs/crafty-coherence-pillars.md`) bound every addition; drive the real app before calling a
feature done. Update the cursor before a unit starts. A finding closes as a false positive only with a proof command in
its row; a spec claim reality falsifies is corrected in the same unit.

## Gates

A commit runs the static gates and the unit tests that import a staged file; a push runs opsec-scan and the gates that
read the pushed range; CI runs every gate and the e2e shards on the exact sha, and its `ci ok` is the verdict (DECISIONS
2026-10-28 items 23, 24). The generated table of every gate and where it runs is in `.claude/rules/gates-and-probes.md`.

## Where state lives

<!-- BEGIN READ-ORDER (regenerate: node frontend/scripts/ci/read-order.mjs --write) -->
**Read in this order** (generated by `frontend/scripts/ci/read-order.mjs`; edit it there):

1. `cd frontend && npm run orient` — HEAD, CI on main and on HEAD, the live Production sha, open PRs, unmerged worktrees, the cursor, registry counts. A main that is not green outranks every queue item.
2. `memory/ACTIVE_PLAN.md` — the cursor: the live task table and the next step.
3. `memory/registry.jsonl` — the one home for open work; how a row is written, laned and closed is `.claude/rules/registry.md`. Closed is final.
4. `docs/superpowers/DECISIONS.md` — the decision record. A reversal is a new dated entry naming the one it supersedes.
5. `memory/STATUS.md` — where the project stands; its §2 and G-ledger are the record the registry was harvested from.
6. `docs/superpowers/INDEX.md` — the doc map: what to read, and which docs are history.
<!-- END READ-ORDER -->

`KEVIN-REVIEW-BATCH.md` is an inbox; DECISIONS settles. Claude Code's auto-memory is machine-local and ungated: rank it
below these files.

## Session close (Kevin, 2026-07-13)

"Get Crafty's remote github surfaces updated too near the end of every session when you hit the context-watermark."
At the watermark, unprompted: kill leaked test processes and list orphan preview tabs
(`sh frontend/scripts/dev/close-preview-tabs.sh`, list only); green the tree or revert the unfinished unit; update the
cursor, the registry, STATUS and the Command Record (edit `docs/superpowers/command-record.json`, run
`node frontend/scripts/ci/command-record.mjs`, then stamp, republish in place, sync:
`frontend/scripts/ci/artifact-currency.mjs`); regenerate `memory/CHANGELOG.md`
(`node frontend/scripts/ci/changelog.mjs --write`, in a committed tree with no merge in progress);
check the README prose is still true; refresh the About line, topics and labels with
`node frontend/scripts/ci/public-face.mjs --live`, then `--apply`; land through a PR.

## Compaction

Preserve the current lane and its plan path, the resume pointer, uncommitted files and these directives. Keep a gate's
command, never its result. After a compaction, run `npm run orient` and `git status -sb` before the first edit. Prefer a
fresh session to a deeply compacted one: the cursor, the registry and git are the handoff.
