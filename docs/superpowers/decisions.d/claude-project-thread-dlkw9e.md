## 2026-12-13 (the landing queue) — [KEVIN] "keep going on everything for Crafty autonomously. Don't ask me for merge permissions"; "How are you handling any merge conflicts between the parallel sessions ... Do we have one for Crafty?"

D+1. **Parallel sessions land one at a time, oldest-queued first, through `frontend/scripts/dev/land.mjs`.** Several
     sessions now work lanes at once (three cloud threads and Kevin's own accounts). Main was never wrong (it moves
     only by a fast-forward to a sha whose `ci ok` passed), but each landing made every other ready PR merge main and
     wait for CI again, and nothing said whose turn it was. GitHub's own merge queue is offered only to repositories
     owned by an organization, and its merge commits would also break the rule that main is the exact sha CI passed;
     a workflow that lands PRs itself would push with the Actions token, whose pushes start no CI. So the lock is a
     label any session can set over the REST API it already has: `land:landing` on the one PR landing now,
     `land:queued` on the PRs waiting, served by when they queued. `claim` takes the lock or queues (exit 3), with a
     re-read four seconds later so that two claims at once leave one holder; a lock older than 120 minutes is stale
     and may be taken; `--jump` lets a fix for a red main skip the queue, never a held lock. `finish` checks that
     `ci ok` concluded `success` on HEAD and that main has not moved before it pushes, so a session that ignores the
     lock costs the holder a re-run, not a wrong main. `npm run orient` now reads open PRs over REST (GraphQL is
     refused in cloud sessions, so it printed "unknown" there) and prints the lock and the queue.

D+2. **DECISIONS items are numbered at landing, from a per-branch fragment.** On 2026-12-13 PRs #116 and #117 both
     wrote item 595 and #119 wrote 596 while open together: every PR inserted at the top of the same file and chose
     the next number on its branch. A lane now writes its entry in `docs/superpowers/decisions.d/<branch>.md` with
     items `D+1`, `D+2` and cites them as `item D+1`; `land.mjs prepare`, under the lock and after merging main, puts
     the entry on top with the next free numbers and replaces the placeholders in the records the branch changed,
     leaving any written inside backticks, as this sentence's are. The registry already merges by union
     (`.gitattributes`). The cursor, STATUS and the Command Record are prose that every lane edits on the same lines,
     so they change only under the lock, after `prepare`. This entry is the first folded that way; its first dry
     run renumbered the format's own description in CLAUDE.md, which is why code spans are skipped. PRs opened
     before it keep their hand-written numbers; the one that lands second renumbers by hand while it holds the lock.
