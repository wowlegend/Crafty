---
name: harness-review
description: The twice-weekly review of The Last Fire's CLAUDE.md, rules, lint config, hooks and dev scripts. Run it when asked to review the harness.
---
# Review the harness

The harness is `CLAUDE.md`, `.claude/`, `docs/HANDOVER.md`, `frontend/oxlint.config.ts`, `frontend/tsconfig.json`, `.githooks/`, `frontend/.knip.json`, the scripts in
`frontend/scripts/dev/` and `memory/registry.jsonl`. It exists to make sessions fast and right. Aim for an hour. **Nothing worth
changing is a good result: then change nothing.**

1. **Since when.** The `harness-review` file in `docs/superpowers/decisions.d/` names the commit it reviewed. Look only at
   `git diff --stat <commit>..origin/main` and what follows from it.
2. **What cost sessions time.** This is where the changes come from: the PRs labelled `broke-main`, reverts, trains that stopped and
   why, and `git log` for the same kind of mend more than twice. That gets a fix: a type or a lint rule if one can see it, else a script, else one
   line of prose where the reader will be standing.
3. **Is every line still true.** `npm run lint` finds the names that are gone; what a line says of a thing that is still there, it cannot. Three read-only
   helpers side by side (tests and landing; co-op, input and movement; code and land), told to open what each line names and not to trust a test by its
   title, found some twenty false claims on 2027-01-01.
4. **Does it reach the reader.** Cloud threads load the root `CLAUDE.md` and the skills by themselves, and nothing else: no rule with
   `paths:`, no nested `CLAUDE.md`, no hook or permission from `.claude/settings.json` (measured 2026-12-23; the docs page
   is code.claude.com/docs/en/claude-projects, "What threads pick up"). Check that this still holds before relying on it.
5. **Cut.** A line stays if removing it would let a strong engineer make a mistake a player notices. Out go: what a file's header says, what lint, a type
   or a test says when it is broken, what `orient` and `land.mjs` print, numbers that change, and how a thing came to be. Kevin's own words stay.
   The rules grow by themselves, line by good line: lower `ROOM` in `scripts/dev/rules.mjs` after a cut, and never raise it to let a line in.
6. **Prune the registry:** delete rows that are done, or that no player would notice.
7. **Tools.** `npm outdated` for the linters and test runner, and the Claude Code changelog. Upgrade for a reason you can name.
8. **Write down** in that one file, in place of what it said: the commit reviewed, the sizes, what changed and why, what was tried and
   rejected. Land it as small PRs.

The landing train, `.github/workflows/` and `frontend/scripts/ci/` belong to whoever is working on landing: suggest, do not
edit, while that work is open.
