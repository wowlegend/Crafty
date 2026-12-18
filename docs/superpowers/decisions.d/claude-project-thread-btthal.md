## 2026-12-18 (landing tool: unfold) — [LOOP] a fold that never landed goes back to its fragment in one command

D+1. **`land.mjs unfold` returns a fold that never landed to the branch's fragment** (`scripts/dev/land.mjs`
     `unfoldRecord`, `unnumberOwnLines`). #138 folded its sixteen items as 761 to 776, released the lock for #141,
     and #141 landed as 761 to 767; prepare refused the stranded fold, as it should, and the record and its
     citations were renumbered by hand. One replacement ran over a row twice and gave it the wrong item, caught by
     reading the closures back. The command takes every record section that opens a stranded item out as the
     fragment, numbered D+1.. from the lowest, and writes each cited number back to its D+k in the branch's own lines
     (lines main does not hold, so main's citation of the number it gave elsewhere stays). A section mixing kept and
     stranded items, a merge in progress, or a fragment already present is refused; a stranded number outside a
     citation, as in "(770)" or "763's", is listed for the writer, never guessed. Mutation-proven (UF1 to UF4), and
     run against #138's own record and registry before its merge: all sixteen items came back, one bare cite listed.
     Reflection: a recovery the tool's own message described in a sentence was done by hand under the lock, where a
     slip costs a landing; the fix is the command, and prepare's refusal now names it.
