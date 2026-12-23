# The harness reviewed: 2026-12-23, at 9ef7d69f

Kevin, 2026-12-23: "Can you also periodically review and update and enhance the entire Claude MD plus all the rules and linters
and all the harness stuff?" The checklist for the next pass is `.claude/skills/harness-review/SKILL.md`.

**The topic rules had never reached a cloud session.** Every thread that works on Crafty loads the root `CLAUDE.md` and nothing
else by itself: rules with `paths:`, nested `CLAUDE.md` files, hooks and permissions are all skipped there (two probes, and the
docs say so). `CLAUDE.md` said they load by themselves. It now names each file and when to read it.

**About ten claims in those rules were false,** most since the morning's removal of 430 tests: the capture-guard count, the
raw-frame-delta census and the key-map scan no longer checked anything. The rules are rewritten to what is true and not
visible in the code, 30.9 KB to 13.4 KB. What a selector can see is now lint, at the line, in the commit hook: a raw frame delta, a
bare kinematic move, Rapier's own ground flag, capture read at module scope, `fragmentNode`, and 38 more of ESLint's own
bug rules (none had a hit in the code; four crashes shipped from one of that kind).

**Deleted:** five tests that no longer touched the game, one that ran the linter a second time, the compaction hook (its one
job was to list the rules), the old cursor and status files, and 844 registry rows: 657 closed, and 187 open about gates, flakes of
the retired software-rendered suite, and records. What is left is what a player would notice.

**ESLint 10, without a React plugin.** Version 9 stopped being maintained in August, and 10 reads JSX by itself, which was all
`eslint-plugin-react` was here for. With it and two unused Babel packages gone an install brings 418 packages, not 552.
`npm install` now turns the commit hook on, where no hooks path is set: cloud sessions had been committing without it.

**Tried and not taken:** `eslint-plugin-react-hooks` 7 (no broken hook order; 85 compiler findings that fight how R3F works), a ban
on React state inside `useFrame` (26 hits, all harmless: R3F always calls the newest callback, so the old rule overclaimed), a
ban on swallowed waits in specs (29 hits to sort first).
