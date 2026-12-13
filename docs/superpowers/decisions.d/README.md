# Decisions waiting to land

A lane writes its decisions here, not in `../DECISIONS.md`, so that two PRs open at once never edit the same lines
or take the same item number (DECISIONS 2026-12-13, the landing queue). One file per branch, named for it with each
`/` as `-` (`claude/project-thread-x` writes `claude-project-thread-x.md`). It holds one entry exactly as it will
read in DECISIONS, with its items numbered `D+1.`, `D+2.` and so on:

```
## 2026-12-13 (what the lane did) — [KEVIN] "his words" or [LOOP]

D+1. **The decision in one sentence.** Why, and what shipped. See item D+2.

D+2. **The next one.**
```

Anywhere else in the PR (a registry row, the cursor, a spec) cite them as `item D+1`. Under the landing lock,
`node frontend/scripts/dev/land.mjs prepare` merges main, puts the entry at the top of DECISIONS with the next free
numbers, replaces every `D+n` in the records the branch changed (Markdown, JSON, JSONL, HTML), deletes the fragment
and commits. A commit message is history and keeps its `D+n`; the fold's commit names the numbers.

`fold` refuses a fragment with no dated `## ` heading, an item with a real number, or items that skip.
